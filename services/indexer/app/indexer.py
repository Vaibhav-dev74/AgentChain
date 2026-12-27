"""
AgentChain AI - Blockchain Event Indexer Service
Listens to smart contract events on ActionLedger, AgentRegistry, PolicyManager, and RewardVault,
decoding event names, deduplicating logs, and syncing execution telemetry to the database.
"""
import sys
import os
import asyncio
import json
import logging
from typing import Dict, Any, Optional
from web3 import AsyncWeb3, AsyncHTTPProvider

# Ensure services/api is in sys.path
api_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "api"))
if api_dir not in sys.path:
    sys.path.insert(0, api_dir)

from sqlalchemy import select
from app.core.config import settings
from app.db.session import SessionLocal
from app.models.blockchain import BlockchainEvent
from app.services.blockchain_service import keccak256_hex

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("agentchain.indexer")

# Canonical Solidity event signatures -> human-readable event name
KNOWN_EVENT_TOPICS: Dict[str, str] = {
    keccak256_hex(b"ActionProposed(bytes32,bytes32,bytes32,address,address,uint256,bytes,uint256)"): "ActionProposed",
    keccak256_hex(b"ActionApproved(bytes32,address,uint256)"): "ActionApproved",
    keccak256_hex(b"ActionExecuted(bytes32,address,bytes,uint256)"): "ActionExecuted",
    keccak256_hex(b"ActionRejected(bytes32,address,string,uint256)"): "ActionRejected",
    keccak256_hex(b"AgentRegistered(address,bytes32,string,string,address,uint256)"): "AgentRegistered",
    keccak256_hex(b"AgentStatusUpdated(address,bool,address,uint256)"): "AgentStatusUpdated",
    keccak256_hex(b"PolicySet(bytes32,uint256,uint256,bool,bool,bool,uint256,address)"): "PolicySet",
    keccak256_hex(b"TargetWhitelisted(bytes32,address,bool,address)"): "TargetWhitelisted",
    keccak256_hex(b"RewardDistributed(address,uint256,bytes32,address,uint256)"): "RewardDistributed",
}


class BlockchainIndexer:
    def __init__(self):
        self.w3 = AsyncWeb3(AsyncHTTPProvider(settings.ETHEREUM_RPC_URL))
        self.last_scanned_block = 0
        self.is_running = False

    async def initialize(self):
        try:
            connected = await self.w3.is_connected()
            if connected:
                current = await self.w3.eth.block_number
                # Start from genesis on local dev networks if low block count, else current
                self.last_scanned_block = 0 if current <= 50 else current
                logger.info(f"Connected to EVM node (head={current}). Scanning from block {self.last_scanned_block}")
            else:
                logger.warning("Could not connect to EVM RPC. Indexer will operate in standby mode.")
        except Exception as e:
            logger.warning(f"RPC connection warning: {e}")

    async def index_block_range(self, from_block: int, to_block: int):
        """Index events across all configured AgentChain contracts."""
        addresses = [
            addr
            for addr in [
                settings.ACTION_LEDGER_ADDRESS,
                settings.AGENT_REGISTRY_ADDRESS,
                settings.POLICY_MANAGER_ADDRESS,
                settings.REWARD_VAULT_ADDRESS,
            ]
            if addr
        ]
        try:
            logs = await self.w3.eth.get_logs(
                {
                    "fromBlock": from_block,
                    "toBlock": to_block,
                    "address": addresses,
                }
            )
            for log in logs:
                self._process_log(log)
        except Exception as e:
            logger.debug(f"Error querying logs from block {from_block} to {to_block}: {e}")

    def _process_log(self, log: Dict[str, Any]):
        tx_hash_raw = log.get("transactionHash", "")
        tx_hash = "0x" + tx_hash_raw.hex() if hasattr(tx_hash_raw, "hex") else str(tx_hash_raw)
        if not tx_hash.startswith("0x"):
            tx_hash = "0x" + tx_hash

        log_index = int(log.get("logIndex", 0))
        topics = [
            ("0x" + t.hex() if hasattr(t, "hex") else str(t))
            for t in log.get("topics", [])
        ]
        topic0 = topics[0].lower() if topics else ""
        if topic0 and not topic0.startswith("0x"):
            topic0 = "0x" + topic0
        event_name = KNOWN_EVENT_TOPICS.get(topic0, "ContractEvent")

        with SessionLocal() as session:
            existing = session.execute(
                select(BlockchainEvent).where(
                    BlockchainEvent.transaction_hash == tx_hash,
                    BlockchainEvent.log_index == log_index,
                )
            ).scalar_one_or_none()
            if existing:
                return

            event = BlockchainEvent(
                event_name=event_name,
                contract_address=str(log.get("address", "")),
                transaction_hash=tx_hash,
                block_number=int(log.get("blockNumber", 0)),
                log_index=log_index,
                parameters=json.dumps({"topics": topics}),
            )
            session.add(event)
            session.commit()

    async def start_polling(self, interval_seconds: int = 5):
        """Continuous polling loop for new blocks."""
        self.is_running = True
        await self.initialize()

        while self.is_running:
            try:
                if await self.w3.is_connected():
                    current_block = await self.w3.eth.block_number
                    if current_block > self.last_scanned_block:
                        await self.index_block_range(self.last_scanned_block + 1, current_block)
                        self.last_scanned_block = current_block
            except Exception as e:
                logger.error(f"Indexer loop error: {e}")
            await asyncio.sleep(interval_seconds)

    def stop(self):
        self.is_running = False


if __name__ == "__main__":
    indexer = BlockchainIndexer()
    asyncio.run(indexer.start_polling())
