"""
Database connection and session factory for AgentChain API
"""
from typing import Generator
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker, Session

from app.core.config import settings
from app.models.base import Base
from app.models.user import User, Wallet
from app.models.agent import Agent, AgentPermission
from app.models.policy import PolicyRule
from app.models.proposal import ActionProposal, ProposalApproval, ProposalExecution
from app.models.blockchain import BlockchainEvent, TransactionRecord, AuditLog
from app.core.security import get_password_hash

# Handle SQLite options
engine_kwargs = {"echo": False}
if "sqlite" in settings.DATABASE_URL:
    engine_kwargs["connect_args"] = {"check_same_thread": False}

engine = create_engine(settings.DATABASE_URL, **engine_kwargs)

SessionLocal = sessionmaker(
    bind=engine,
    autocommit=False,
    autoflush=False,
    expire_on_commit=False,
)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db() -> None:
    """Create tables and seed initial administrator, agent, and default policy."""
    Base.metadata.create_all(bind=engine)

    with SessionLocal() as session:
        # 1. Check if admin user exists
        admin = session.execute(select(User).where(User.username == "admin")).scalar_one_or_none()
        if not admin:
            admin = User(
                username="admin",
                email="admin@agentchain.ai",
                hashed_password=get_password_hash("AdminPass123!"),
                role="ADMIN",
                is_active=True,
                wallet_address="0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
            )
            session.add(admin)
            session.flush()

            admin_wallet = Wallet(
                user_id=admin.id,
                address="0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
                chain_id=settings.CHAIN_ID,
                is_primary=True,
            )
            session.add(admin_wallet)

        # 2. Check if default Genesis Sentinel Agent exists
        agent = session.execute(
            select(Agent).where(Agent.name == "Genesis Sentinel Agent")
        ).scalar_one_or_none()
        if not agent:
            agent = Agent(
                name="Genesis Sentinel Agent",
                agent_address="0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
                role="AGENT_ROLE",
                description="Core AI Sentinel authorized to formulate verified on-chain action proposals.",
                is_active=True,
                registered_by="0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
                metadata_uri="ipfs://agent-chain-genesis-agent",
            )
            session.add(agent)
            session.flush()

            perm = AgentPermission(
                agent_id=agent.id,
                operation_type="REWARD_ISSUANCE",
                max_amount=50.0,
                is_allowed=True,
            )
            session.add(perm)

        # 3. Check if default policy exists
        policy = session.execute(
            select(PolicyRule).where(PolicyRule.operation_type == "REWARD_ISSUANCE")
        ).scalar_one_or_none()
        if not policy:
            policy = PolicyRule(
                name="Default Reward Issuance Policy",
                operation_type="REWARD_ISSUANCE",
                max_amount=50.0,
                allowed_targets=settings.REWARD_VAULT_ADDRESS,
                require_user_approval=True,
                required_role="OPERATOR",
                cooldown_period_seconds=10,
                is_active=True,
                version=1,
                description="Controls automated reward allocations. Requires human operator approval.",
            )
            session.add(policy)

            token_policy = PolicyRule(
                name="Restricted Token Transfer Policy",
                operation_type="TOKEN_TRANSFER",
                max_amount=25.0,
                allowed_targets="*",
                require_user_approval=True,
                required_role="ADMIN",
                cooldown_period_seconds=60,
                is_active=True,
                version=1,
                description="Strict governance policy for token disbursements.",
            )
            session.add(token_policy)

        session.commit()
