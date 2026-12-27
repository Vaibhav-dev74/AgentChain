/**
 * Smart Contract ABIs, Deployed Addresses, and Block Explorer Helpers
 */
export const CONTRACT_ADDRESSES = {
  ActionLedger: import.meta.env.VITE_ACTION_LEDGER_ADDRESS || '0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0',
  AgentRegistry: import.meta.env.VITE_AGENT_REGISTRY_ADDRESS || '0x5FbDB2315678afecb367f032d93F642f64180aa3',
  PolicyManager: import.meta.env.VITE_POLICY_MANAGER_ADDRESS || '0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512',
  RewardVault: import.meta.env.VITE_REWARD_VAULT_ADDRESS || '0xCf7Ed3AccA5a467e9e704C703E8D87F634fB0Fc9',
};

/**
 * Returns a public web explorer URL for public networks (e.g. Sepolia),
 * or null for local development EVM chains (Hardhat 31337) that do not have an HTML explorer.
 */
export function getBlockExplorerUrl(
  chainId: number | null | undefined,
  kind: 'tx' | 'address',
  value: string
): string | null {
  if (chainId === 11155111) {
    return `https://sepolia.etherscan.io/${kind}/${value}`;
  }
  if (chainId === 1) {
    return `https://etherscan.io/${kind}/${value}`;
  }
  return null;
}

export const ACTION_LEDGER_ABI = [
  {
    inputs: [
      { internalType: 'bytes32', name: 'actionId', type: 'bytes32' },
      { internalType: 'bytes32', name: 'operationType', type: 'bytes32' },
      { internalType: 'address', name: 'target', type: 'address' },
      { internalType: 'uint256', name: 'value', type: 'uint256' },
      { internalType: 'bytes', name: 'callData', type: 'bytes' },
    ],
    name: 'proposeAction',
    outputs: [{ internalType: 'bytes32', name: '', type: 'bytes32' }],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [{ internalType: 'bytes32', name: 'actionId', type: 'bytes32' }],
    name: 'approveAndExecuteAction',
    outputs: [{ internalType: 'bytes', name: '', type: 'bytes' }],
    stateMutability: 'payable',
    type: 'function',
  },
  {
    inputs: [{ internalType: 'bytes32', name: 'actionId', type: 'bytes32' }],
    name: 'approveAction',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [
      { internalType: 'bytes32', name: 'actionId', type: 'bytes32' },
      { internalType: 'string', name: 'reason', type: 'string' },
    ],
    name: 'rejectAction',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [{ internalType: 'bytes32', name: 'actionId', type: 'bytes32' }],
    name: 'getAction',
    outputs: [
      {
        components: [
          { internalType: 'bytes32', name: 'actionId', type: 'bytes32' },
          { internalType: 'bytes32', name: 'proposalHash', type: 'bytes32' },
          { internalType: 'bytes32', name: 'operationType', type: 'bytes32' },
          { internalType: 'address', name: 'agent', type: 'address' },
          { internalType: 'address', name: 'target', type: 'address' },
          { internalType: 'uint256', name: 'value', type: 'uint256' },
          { internalType: 'bytes', name: 'callData', type: 'bytes' },
          { internalType: 'address', name: 'approvedBy', type: 'address' },
          { internalType: 'uint8', name: 'status', type: 'uint8' },
          { internalType: 'uint256', name: 'proposedAt', type: 'uint256' },
          { internalType: 'uint256', name: 'approvedAt', type: 'uint256' },
          { internalType: 'uint256', name: 'executedAt', type: 'uint256' },
          { internalType: 'string', name: 'rejectionReason', type: 'string' },
        ],
        internalType: 'struct ActionLedger.ActionRecord',
        name: '',
        type: 'tuple',
      },
    ],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [],
    name: 'getActionCount',
    outputs: [{ internalType: 'uint256', name: '', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
] as const;

export const AGENT_REGISTRY_ABI = [
  {
    inputs: [
      { internalType: 'address', name: 'agentAddress', type: 'address' },
      { internalType: 'bytes32', name: 'role', type: 'bytes32' },
      { internalType: 'string', name: 'name', type: 'string' },
      { internalType: 'string', name: 'metadataURI', type: 'string' },
    ],
    name: 'registerAgent',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [
      { internalType: 'address', name: 'agentAddress', type: 'address' },
      { internalType: 'bool', name: 'isActive', type: 'bool' },
    ],
    name: 'setAgentStatus',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [{ internalType: 'address', name: 'agentAddress', type: 'address' }],
    name: 'isAgentActive',
    outputs: [{ internalType: 'bool', name: '', type: 'bool' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [],
    name: 'getAllAgents',
    outputs: [
      {
        components: [
          { internalType: 'address', name: 'agentAddress', type: 'address' },
          { internalType: 'bytes32', name: 'role', type: 'bytes32' },
          { internalType: 'string', name: 'name', type: 'string' },
          { internalType: 'string', name: 'metadataURI', type: 'string' },
          { internalType: 'bool', name: 'isActive', type: 'bool' },
          { internalType: 'uint256', name: 'registeredAt', type: 'uint256' },
          { internalType: 'uint256', name: 'updatedAt', type: 'uint256' },
        ],
        internalType: 'struct AgentRegistry.Agent[]',
        name: '',
        type: 'tuple[]',
      },
    ],
    stateMutability: 'view',
    type: 'function',
  },
] as const;

export const POLICY_MANAGER_ABI = [
  {
    inputs: [
      { internalType: 'bytes32', name: 'operationType', type: 'bytes32' },
      { internalType: 'address', name: 'target', type: 'address' },
      { internalType: 'uint256', name: 'amount', type: 'uint256' },
    ],
    name: 'validateAction',
    outputs: [
      { internalType: 'bool', name: 'isValid', type: 'bool' },
      { internalType: 'string', name: 'reason', type: 'string' },
    ],
    stateMutability: 'view',
    type: 'function',
  },
] as const;
