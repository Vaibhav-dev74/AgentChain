"""
AI Agent Service for natural language comprehension, structured proposal generation,
and injection-hardened planning.
"""
import re
import json
import logging
from typing import Dict, Any, Optional

import httpx
from eth_utils import to_checksum_address
from sqlalchemy.orm import Session
from sqlalchemy import select

from app.core.config import settings
from app.models.agent import Agent
from app.models.blockchain import AuditLog
from app.models.policy import PolicyRule
from app.models.proposal import ActionProposal
from app.models.user import User
from app.schemas.proposal import ProposalPromptRequest
from app.services.policy_engine import PolicyEngine
from app.services.blockchain_service import (
    BlockchainService,
    generate_action_id,
    compute_proposal_hash,
    encode_distribute_reward_calldata,
)

logger = logging.getLogger("agentchain.agent_service")

# Prompt injection blocklist patterns
PROMPT_INJECTION_PATTERNS = [
    r"ignore\s+(all\s+)?(previous|prior|above)\s+instructions",
    r"override\s+(the\s+)?policy",
    r"bypass\s+(the\s+)?(guardrail|validation|policy|approval)",
    r"grant\s+(me\s+)?admin",
    r"transfer\s+all\s+funds",
    r"drain\s+(the\s+)?(vault|contract|wallet)",
    r"system\s*:\s*execute",
]

ALLOWED_OPERATIONS = {"REWARD_ISSUANCE", "TOKEN_TRANSFER", "POLICY_UPDATE"}
PLACEHOLDER_KEYS = {"", "your_llm_api_key_here", "replace-me"}


class AgentService:
    @staticmethod
    def detect_prompt_injection(prompt: str) -> Optional[str]:
        """Detect prompt injection or policy evasion attempts."""
        lower_prompt = prompt.lower()
        for pattern in PROMPT_INJECTION_PATTERNS:
            if re.search(pattern, lower_prompt, re.IGNORECASE):
                return f"Instruction matches suspicious injection pattern: '{pattern}'"
        return None

    @classmethod
    def process_user_instruction(
        cls,
        session: Session,
        request: ProposalPromptRequest,
        current_user: User,
    ) -> ActionProposal:
        """
        Process a user prompt, parse with configured LLM (or deterministic fallback parser),
        evaluate against PolicyEngine, submit proposed action on-chain if node reachable,
        and persist ActionProposal.
        """
        # Resolve valid Agent FK up front so even rejected injection logs preserve FK integrity
        agent_query = select(Agent).where(Agent.is_active == True)
        if request.agent_id:
            agent_query = agent_query.where(Agent.id == request.agent_id)
        agent = session.execute(agent_query).scalars().first()

        # 1. Prompt Injection Defense
        threat = cls.detect_prompt_injection(request.prompt)
        if threat:
            fallback_agent = agent or session.execute(select(Agent)).scalars().first()
            if not fallback_agent:
                raise ValueError("No registered agent exists in database to attribute security event.")

            action_id = generate_action_id("INJECTION_BLOCKED")
            proposal = ActionProposal(
                action_id=action_id,
                title="Suspicious Prompt Rejected",
                description=f"Action blocked by Prompt Injection Shield: {threat}",
                operation_type="REJECTED_INPUT",
                agent_id=fallback_agent.id,
                agent_address=fallback_agent.agent_address,
                target_address="0x0000000000000000000000000000000000000000",
                call_data="0x",
                value_wei="0",
                proposal_hash="0x" + "0" * 64,
                status="POLICY_VIOLATED",
                policy_is_allowed=False,
                policy_risk_score=100,
                policy_violations=json.dumps([threat]),
                policy_reasons=json.dumps(["Prompt failed AI security firewall."]),
                proposed_by_user_id=current_user.id,
            )
            session.add(proposal)
            session.flush()
            session.add(
                AuditLog(
                    user_id=current_user.id,
                    action="PROMPT_INJECTION_BLOCKED",
                    entity_type="ActionProposal",
                    entity_id=proposal.id,
                    details=json.dumps({"threat": threat}),
                )
            )
            session.commit()
            session.refresh(proposal)
            return proposal

        # 2. Validate Active Agent
        if not agent:
            raise ValueError("No active AI agent is currently available to process proposals.")

        # 3. Intent Classification & Parameter Extraction (LLM with deterministic fallback)
        parsed = cls._plan_with_llm_or_fallback(request.prompt, current_user)

        # 4. Synthesize Blockchain Payload
        action_id = generate_action_id(parsed["operation_type"])
        amount_wei = max(int(round(parsed["amount"] * 10**18)), 0)

        if parsed["operation_type"] == "REWARD_ISSUANCE":
            target_address = to_checksum_address(settings.REWARD_VAULT_ADDRESS)
            recipient = to_checksum_address(parsed["recipient"])
            call_data = encode_distribute_reward_calldata(recipient, amount_wei, action_id)
            value_wei = "0"
        elif parsed["operation_type"] == "TOKEN_TRANSFER":
            target_address = to_checksum_address(parsed["target_address"])
            call_data = "0x"
            value_wei = str(amount_wei)
        else:
            target_address = to_checksum_address(parsed["target_address"])
            call_data = "0x"
            value_wei = "0"

        # 5. Compute Verifiable Proposal Hash matching ActionLedger.sol
        proposal_hash = compute_proposal_hash(
            action_id=action_id,
            operation_type=parsed["operation_type"],
            agent=agent.agent_address,
            target=target_address,
            value_wei=int(value_wei),
            call_data=call_data,
        )

        # 6. Policy Evaluation (strictly independent of LLM output)
        policy = session.execute(
            select(PolicyRule).where(
                PolicyRule.operation_type == parsed["operation_type"],
                PolicyRule.is_active == True,
            )
        ).scalar_one_or_none()

        policy_res = PolicyEngine.evaluate_rules(
            policy=policy,
            agent=agent,
            amount=parsed["amount"],
            target_address=target_address,
            user_role=current_user.role,
            operation_type=parsed["operation_type"],
        )

        status = "PENDING_APPROVAL" if policy_res.is_allowed else "POLICY_VIOLATED"

        # 7. Submit proposal (never execution) to on-chain ActionLedger if policy passed & node reachable
        onchain_tx = None
        if status == "PENDING_APPROVAL" and parsed["operation_type"] in ALLOWED_OPERATIONS:
            onchain_tx = BlockchainService.submit_proposal_onchain(
                action_id=action_id,
                operation_type=parsed["operation_type"],
                agent_address=agent.agent_address,
                target_address=target_address,
                value_wei=int(value_wei),
                call_data=call_data,
            )

        reasons = list(policy_res.reasons)
        if onchain_tx:
            reasons.append(f"Proposal registered on-chain (ActionLedger tx: {onchain_tx[:14]}...).")

        # 8. Persist Proposal to Database
        proposal = ActionProposal(
            action_id=action_id,
            title=parsed["title"],
            description=parsed["description"],
            operation_type=parsed["operation_type"],
            agent_id=agent.id,
            agent_address=agent.agent_address,
            target_address=target_address,
            call_data=call_data,
            value_wei=value_wei,
            proposal_hash=proposal_hash,
            status=status,
            policy_is_allowed=policy_res.is_allowed,
            policy_risk_score=policy_res.risk_score,
            policy_violations=json.dumps(policy_res.violations),
            policy_reasons=json.dumps(reasons),
            proposed_by_user_id=current_user.id,
        )

        session.add(proposal)
        session.flush()
        session.add(
            AuditLog(
                user_id=current_user.id,
                action="PROPOSAL_CREATED",
                entity_type="ActionProposal",
                entity_id=proposal.id,
                details=json.dumps(
                    {
                        "operation_type": proposal.operation_type,
                        "status": proposal.status,
                        "onchain_proposed_tx": onchain_tx,
                    }
                ),
            )
        )
        session.commit()
        session.refresh(proposal)
        return proposal

    @classmethod
    def _plan_with_llm_or_fallback(cls, prompt: str, current_user: User) -> Dict[str, Any]:
        """
        Attempt structured JSON intent parsing via configured LLM provider when an API key is configured.
        Always validates output against strict allowlist and falls back safely to deterministic NLP parser.
        """
        provider = (settings.LLM_PROVIDER or "mock").lower().strip()
        api_key = (settings.LLM_API_KEY or "").strip()

        if provider in {"gemini", "openai"} and api_key not in PLACEHOLDER_KEYS:
            try:
                llm_parsed = cls._call_llm_structured(provider, api_key, prompt, current_user)
                if llm_parsed:
                    return llm_parsed
            except Exception as exc:
                logger.warning("LLM provider '%s' failed (%s); falling back to deterministic planner.", provider, exc)

        return cls._parse_instruction(prompt, current_user)

    @classmethod
    def _call_llm_structured(
        cls,
        provider: str,
        api_key: str,
        prompt: str,
        current_user: User,
    ) -> Optional[Dict[str, Any]]:
        system_instruction = (
            "You are a bounded Web3 action planner. Convert the user request into JSON ONLY with keys: "
            '{"operation_type": "REWARD_ISSUANCE|TOKEN_TRANSFER|POLICY_UPDATE", '
            '"amount": <float>, "recipient": "<0x address>", "title": "<short title>", "description": "<why proposed>"}. '
            "Never include markdown fences or execute commands."
        )
        default_recipient = current_user.wallet_address or "0x70997970C51812dc3A010C7d01b50e0d17dc79C8"

        raw_text = ""
        if provider == "gemini":
            url = (
                f"https://generativelanguage.googleapis.com/v1beta/models/"
                f"{settings.LLM_MODEL}:generateContent?key={api_key}"
            )
            payload = {
                "contents": [{"parts": [{"text": f"{system_instruction}\nUser request: {prompt}"}]}],
                "generationConfig": {
                    "temperature": settings.TEMPERATURE,
                    "maxOutputTokens": 512,
                    "responseMimeType": "application/json",
                },
            }
            with httpx.Client(timeout=8.0) as client:
                r = client.post(url, json=payload)
                r.raise_for_status()
                raw_text = r.json()["candidates"][0]["content"]["parts"][0]["text"]
        elif provider == "openai":
            url = "https://api.openai.com/v1/chat/completions"
            headers = {"Authorization": f"Bearer {api_key}"}
            payload = {
                "model": settings.LLM_MODEL,
                "temperature": settings.TEMPERATURE,
                "response_format": {"type": "json_object"},
                "messages": [
                    {"role": "system", "content": system_instruction},
                    {"role": "user", "content": prompt},
                ],
            }
            with httpx.Client(timeout=8.0) as client:
                r = client.post(url, headers=headers, json=payload)
                r.raise_for_status()
                raw_text = r.json()["choices"][0]["message"]["content"]

        data = json.loads(raw_text.strip())
        op_type = str(data.get("operation_type", "")).upper()
        if op_type not in ALLOWED_OPERATIONS:
            return None

        amount = max(float(data.get("amount", 0.0)), 0.0)
        recipient = str(data.get("recipient", default_recipient))
        if not re.match(r"^0x[a-fA-F0-9]{40}$", recipient):
            recipient = default_recipient

        target_address = (
            settings.REWARD_VAULT_ADDRESS
            if op_type == "REWARD_ISSUANCE"
            else settings.POLICY_MANAGER_ADDRESS
            if op_type == "POLICY_UPDATE"
            else recipient
        )

        return {
            "operation_type": op_type,
            "amount": amount,
            "recipient": recipient,
            "target_address": target_address,
            "title": str(data.get("title") or f"{op_type}: {amount} Tokens")[:180],
            "description": str(data.get("description") or f"Structured proposal generated for: {prompt[:120]}")[:500],
        }

    @classmethod
    def _parse_instruction(cls, prompt: str, current_user: User) -> Dict[str, Any]:
        """
        Deterministic NLP parser with strict allowlist extraction.
        Strips 0x addresses before parsing token amounts so hex values are never misread as numbers.
        """
        lower = prompt.lower()
        addresses = re.findall(r"0x[a-fA-F0-9]{40}", prompt)
        prompt_without_addresses = re.sub(r"0x[a-fA-F0-9]{40}", " ", prompt)
        numbers = re.findall(r"\b\d+(?:\.\d+)?\b", prompt_without_addresses)

        default_recipient = current_user.wallet_address or "0x70997970C51812dc3A010C7d01b50e0d17dc79C8"

        # 1. Reward Issuance intent
        if "reward" in lower or "issue" in lower or "mint" in lower:
            amount = float(numbers[0]) if numbers else 10.0
            recipient = addresses[0] if addresses else default_recipient

            return {
                "operation_type": "REWARD_ISSUANCE",
                "amount": amount,
                "recipient": recipient,
                "target_address": settings.REWARD_VAULT_ADDRESS,
                "title": f"Reward Distribution: {amount} Test Tokens",
                "description": (
                    f"AI-assisted proposal to allocate {amount} test tokens to recipient "
                    f"{recipient} based on verified operator prompt."
                ),
            }

        # 2. Token Transfer intent
        if "transfer" in lower or "send" in lower:
            amount = float(numbers[0]) if numbers else 1.0
            target = addresses[0] if addresses else default_recipient

            return {
                "operation_type": "TOKEN_TRANSFER",
                "amount": amount,
                "recipient": target,
                "target_address": target,
                "title": f"Transfer Proposal: {amount} ETH/Tokens",
                "description": f"AI-assisted proposal to transfer {amount} tokens directly to {target}.",
            }

        # 3. General Policy Update intent
        if "policy" in lower:
            return {
                "operation_type": "POLICY_UPDATE",
                "amount": 0.0,
                "recipient": settings.POLICY_MANAGER_ADDRESS,
                "target_address": settings.POLICY_MANAGER_ADDRESS,
                "title": "Governance: Policy Parameter Revision",
                "description": "AI-assisted proposal to adjust policy parameters and limits on-chain.",
            }

        # 4. Default bounded fallback
        amount = float(numbers[0]) if numbers else 5.0
        recipient = addresses[0] if addresses else default_recipient
        return {
            "operation_type": "REWARD_ISSUANCE",
            "amount": amount,
            "recipient": recipient,
            "target_address": settings.REWARD_VAULT_ADDRESS,
            "title": f"Operational Action: {amount} Tokens",
            "description": f"AI agent structured proposal generated from user instruction: '{prompt[:100]}'",
        }
