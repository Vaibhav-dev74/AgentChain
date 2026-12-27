"""
Blockchain interaction, keccak hashing, ABI encoding, and JSON-RPC service
"""
import logging
import uuid
from typing import Dict, Any, Optional

import httpx
from Crypto.Hash import keccak
from eth_abi import encode as abi_encode
from eth_account import Account
from eth_utils import to_checksum_address

from app.core.config import settings

logger = logging.getLogger("agentchain.blockchain")


def keccak256_bytes(data: bytes) -> bytes:
    """Computes raw 32-byte Ethereum keccak256 digest."""
    k = keccak.new(digest_bits=256)
    k.update(data)
    return k.digest()


def keccak256_hex(data: bytes) -> str:
    """Computes exact Ethereum keccak256 0x-prefixed hex hash."""
    return "0x" + keccak256_bytes(data).hex()


def generate_action_id(seed: str = "") -> str:
    """Generate a unique 32-byte actionId hex string."""
    random_bytes = (seed + str(uuid.uuid4())).encode("utf-8")
    return keccak256_hex(random_bytes)


def _hex_to_bytes32(hex_str: str) -> bytes:
    clean = hex_str.lower().replace("0x", "").zfill(64)
    return bytes.fromhex(clean[:64])


def _hex_to_bytes(hex_str: str) -> bytes:
    if not hex_str or hex_str == "0x":
        return b""
    clean = hex_str.lower().replace("0x", "")
    if len(clean) % 2 == 1:
        clean = "0" + clean
    return bytes.fromhex(clean)


def encode_distribute_reward_calldata(recipient: str, amount_wei: int, action_id_hex: str) -> str:
    """
    Encodes distributeReward(address recipient, uint256 amount, bytes32 actionId)
    Function selector: keccak256("distributeReward(address,uint256,bytes32)")[:4] = 0xd1ebdbb2
    """
    selector = keccak256_bytes(b"distributeReward(address,uint256,bytes32)")[:4]
    encoded_args = abi_encode(
        ["address", "uint256", "bytes32"],
        [to_checksum_address(recipient), int(amount_wei), _hex_to_bytes32(action_id_hex)],
    )
    return "0x" + (selector + encoded_args).hex()


def compute_proposal_hash(
    action_id: str,
    operation_type: str,
    agent: str,
    target: str,
    value_wei: int,
    call_data: str,
) -> str:
    """
    Computes exact ABI-encoded keccak256 hash matching ActionLedger.computeProposalHash:
    keccak256(abi.encode(actionId, operationTypeHash, agent, target, value, keccak256(callData)))
    """
    op_type_bytes = keccak256_bytes(operation_type.encode("utf-8"))
    call_data_hash = keccak256_bytes(_hex_to_bytes(call_data))
    encoded = abi_encode(
        ["bytes32", "bytes32", "address", "address", "uint256", "bytes32"],
        [
            _hex_to_bytes32(action_id),
            op_type_bytes,
            to_checksum_address(agent),
            to_checksum_address(target),
            int(value_wei),
            call_data_hash,
        ],
    )
    return keccak256_hex(encoded)


def _rpc_call(method: str, params: list, timeout: float = 1.5) -> Any:
    """Lightweight JSON-RPC helper using httpx with bounded timeout."""
    payload = {"jsonrpc": "2.0", "method": method, "params": params, "id": 1}
    with httpx.Client(timeout=timeout) as client:
        resp = client.post(settings.ETHEREUM_RPC_URL, json=payload)
        resp.raise_for_status()
        body = resp.json()
        if "error" in body:
            raise RuntimeError(body["error"].get("message", "RPC error"))
        return body.get("result")


class BlockchainService:
    @staticmethod
    def get_deployed_contracts() -> Dict[str, str]:
        return {
            "AgentRegistry": settings.AGENT_REGISTRY_ADDRESS,
            "PolicyManager": settings.POLICY_MANAGER_ADDRESS,
            "ActionLedger": settings.ACTION_LEDGER_ADDRESS,
            "RewardVault": settings.REWARD_VAULT_ADDRESS,
        }

    @staticmethod
    def get_latest_block_info() -> Dict[str, Any]:
        """Query live EVM RPC for current block height and chain connection status."""
        try:
            hex_block = _rpc_call("eth_blockNumber", [], timeout=1.0)
            hex_chain = _rpc_call("eth_chainId", [], timeout=1.0)
            block_num = int(hex_block, 16) if hex_block else 0
            chain_id = int(hex_chain, 16) if hex_chain else settings.CHAIN_ID
            return {
                "latest_block": block_num,
                "chain_id": chain_id,
                "connected": True,
            }
        except Exception:
            return {
                "latest_block": 0,
                "chain_id": settings.CHAIN_ID,
                "connected": False,
            }

    @staticmethod
    def has_contract_code(address: str) -> bool:
        try:
            code = _rpc_call("eth_getCode", [to_checksum_address(address), "latest"], timeout=1.0)
            return bool(code and code != "0x" and len(code) > 2)
        except Exception:
            return False

    @classmethod
    def submit_proposal_onchain(
        cls,
        action_id: str,
        operation_type: str,
        agent_address: str,
        target_address: str,
        value_wei: int,
        call_data: str,
    ) -> Optional[str]:
        """
        Submit an AI-formulated proposal (NOT execution) to ActionLedger.proposeAction(...)
        so that human reviewers can subsequently authorize & execute it on-chain via MetaMask.
        Returns tx hash if submitted on live EVM node, or None if node/key unavailable.
        """
        private_key = (settings.DEPLOYER_PRIVATE_KEY or "").strip()
        if not private_key or not private_key.startswith("0x"):
            return None

        try:
            account = Account.from_key(private_key)
            if account.address.lower() != agent_address.lower():
                logger.info(
                    "Configured key %s does not match agent %s; skipping server-side on-chain proposeAction.",
                    account.address,
                    agent_address,
                )
                return None

            if not cls.has_contract_code(settings.ACTION_LEDGER_ADDRESS):
                logger.debug("ActionLedger contract not found on RPC; keeping proposal off-chain.")
                return None

            # Encode proposeAction(bytes32,bytes32,address,uint256,bytes)
            selector = keccak256_bytes(
                b"proposeAction(bytes32,bytes32,address,uint256,bytes)"
            )[:4]
            op_type_bytes = keccak256_bytes(operation_type.encode("utf-8"))
            encoded_args = abi_encode(
                ["bytes32", "bytes32", "address", "uint256", "bytes"],
                [
                    _hex_to_bytes32(action_id),
                    op_type_bytes,
                    to_checksum_address(target_address),
                    int(value_wei),
                    _hex_to_bytes(call_data),
                ],
            )
            tx_data = "0x" + (selector + encoded_args).hex()

            nonce_hex = _rpc_call("eth_getTransactionCount", [account.address, "pending"], timeout=1.5)
            gas_price_hex = _rpc_call("eth_gasPrice", [], timeout=1.5)
            chain_id_hex = _rpc_call("eth_chainId", [], timeout=1.5)

            tx = {
                "nonce": int(nonce_hex, 16),
                "gasPrice": max(int(gas_price_hex, 16), 1_000_000_000),
                "gas": 500_000,
                "to": to_checksum_address(settings.ACTION_LEDGER_ADDRESS),
                "value": 0,
                "data": tx_data,
                "chainId": int(chain_id_hex, 16),
            }

            signed = account.sign_transaction(tx)
            raw_hex = "0x" + signed.raw_transaction.hex()
            tx_hash = _rpc_call("eth_sendRawTransaction", [raw_hex], timeout=3.0)
            logger.info("Submitted proposal %s on-chain via tx %s", action_id, tx_hash)
            return tx_hash
        except Exception as exc:
            logger.warning("On-chain proposeAction skipped/failed (%s); continuing off-chain.", exc)
            return None

    @staticmethod
    def verify_transaction_receipt(tx_hash: str) -> Optional[Dict[str, Any]]:
        """Attempt to fetch real on-chain receipt from configured RPC."""
        try:
            receipt = _rpc_call("eth_getTransactionReceipt", [tx_hash], timeout=1.5)
            if not receipt:
                return None
            return {
                "block_number": int(receipt["blockNumber"], 16),
                "gas_used": str(int(receipt["gasUsed"], 16)),
                "status": "SUCCESS" if receipt.get("status") == "0x1" else "FAILED",
            }
        except Exception:
            return None
