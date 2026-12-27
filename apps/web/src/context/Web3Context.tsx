import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  createWalletClient,
  custom,
  formatEther,
  createPublicClient,
  http,
  keccak256,
  toBytes,
} from 'viem';
import { sepolia, hardhat } from 'viem/chains';
import { CONTRACT_ADDRESSES, ACTION_LEDGER_ABI, AGENT_REGISTRY_ABI } from '../lib/contracts';

export interface FallbackProposalPayload {
  operationType: string;
  targetAddress: string;
  valueWei: string;
  callData: string;
}

interface Web3ContextType {
  address: `0x${string}` | null;
  chainId: number | null;
  isConnected: boolean;
  isConnecting: boolean;
  balance: string;
  connectWallet: () => Promise<string | null>;
  disconnectWallet: () => void;
  switchNetwork: (targetChainId: number) => Promise<void>;
  approveAndExecuteOnChain: (
    actionId: `0x${string}`,
    valueWei?: bigint,
    fallbackProposal?: FallbackProposalPayload
  ) => Promise<{ hash: `0x${string}`; blockNumber: number; gasUsed: string }>;
}

const DEFAULT_RPC_URL = import.meta.env.VITE_RPC_URL || 'http://127.0.0.1:8545';

const Web3Context = createContext<Web3ContextType | undefined>(undefined);

export const Web3Provider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [address, setAddress] = useState<`0x${string}` | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [balance, setBalance] = useState<string>('0.00');
  const [isConnecting, setIsConnecting] = useState<boolean>(false);

  const getPublicClient = useCallback(
    (activeChainId?: number | null) => {
      const effectiveChain = activeChainId ?? chainId;
      const isSepolia = effectiveChain === 11155111;
      return createPublicClient({
        chain: isSepolia ? sepolia : hardhat,
        transport: http(isSepolia ? 'https://rpc.sepolia.org' : DEFAULT_RPC_URL),
      });
    },
    [chainId]
  );

  const updateBalance = useCallback(
    async (addr: `0x${string}`, activeChainId?: number | null) => {
      try {
        const publicClient = getPublicClient(activeChainId);
        const bal = await publicClient.getBalance({ address: addr });
        setBalance(parseFloat(formatEther(bal)).toFixed(4));
      } catch (err) {
        console.warn('Failed to fetch balance:', err);
      }
    },
    [getPublicClient]
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.ethereum) return;
    const eth = window.ethereum;

    const handleAccountsChanged = (accounts: string[]) => {
      if (accounts.length > 0) {
        const addr = accounts[0] as `0x${string}`;
        setAddress(addr);
        updateBalance(addr);
      } else {
        setAddress(null);
        setBalance('0.00');
      }
    };

    const handleChainChanged = (hexChainId: string) => {
      const parsed = parseInt(hexChainId, 16);
      setChainId(parsed);
      if (address) {
        updateBalance(address, parsed);
      }
    };

    eth.on?.('accountsChanged', handleAccountsChanged);
    eth.on?.('chainChanged', handleChainChanged);

    eth
      .request({ method: 'eth_accounts' })
      .then((accounts: string[]) => {
        if (accounts && accounts.length > 0) {
          const addr = accounts[0] as `0x${string}`;
          setAddress(addr);
          eth.request({ method: 'eth_chainId' }).then((hexChainId: string) => {
            const parsed = parseInt(hexChainId, 16);
            setChainId(parsed);
            updateBalance(addr, parsed);
          });
        }
      })
      .catch(() => {});

    return () => {
      eth.removeListener?.('accountsChanged', handleAccountsChanged);
      eth.removeListener?.('chainChanged', handleChainChanged);
    };
  }, [address, updateBalance]);

  const connectWallet = async (): Promise<string | null> => {
    if (typeof window === 'undefined' || !window.ethereum) {
      alert('MetaMask not detected! Please install MetaMask to sign and execute transactions.');
      return null;
    }

    setIsConnecting(true);
    try {
      const eth = window.ethereum;
      const accounts = (await eth.request({ method: 'eth_requestAccounts' })) as string[];
      if (accounts.length > 0) {
        const addr = accounts[0] as `0x${string}`;
        const hexChainId = (await eth.request({ method: 'eth_chainId' })) as string;
        const parsedChain = parseInt(hexChainId, 16);
        setAddress(addr);
        setChainId(parsedChain);
        await updateBalance(addr, parsedChain);
        return addr;
      }
      return null;
    } catch (err) {
      console.error('Wallet connection failed:', err);
      return null;
    } finally {
      setIsConnecting(false);
    }
  };

  const disconnectWallet = () => {
    setAddress(null);
    setBalance('0.00');
  };

  const switchNetwork = async (targetChainId: number) => {
    if (typeof window === 'undefined' || !window.ethereum) return;
    const eth = window.ethereum;
    const hexChain = `0x${targetChainId.toString(16)}`;
    try {
      await eth.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: hexChain }],
      });
    } catch (switchError: any) {
      // Auto-add Hardhat localhost network if missing in MetaMask (code 4902)
      if (switchError?.code === 4902 && targetChainId === 31337) {
        await eth.request({
          method: 'wallet_addEthereumChain',
          params: [
            {
              chainId: hexChain,
              chainName: 'Hardhat Localhost',
              rpcUrls: [DEFAULT_RPC_URL],
              nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
            },
          ],
        });
      } else {
        console.error('Network switch error:', switchError);
      }
    }
  };

  const approveAndExecuteOnChain = async (
    actionId: `0x${string}`,
    valueWei: bigint = 0n,
    fallbackProposal?: FallbackProposalPayload
  ) => {
    if (!address || typeof window === 'undefined' || !window.ethereum) {
      throw new Error('Wallet not connected');
    }

    const eth = window.ethereum;
    const isSepolia = chainId === 11155111;
    const targetChain = isSepolia ? sepolia : hardhat;
    const ledgerAddress = CONTRACT_ADDRESSES.ActionLedger as `0x${string}`;
    const registryAddress = CONTRACT_ADDRESSES.AgentRegistry as `0x${string}`;

    const walletClient = createWalletClient({
      chain: targetChain,
      transport: custom(eth),
    });
    const publicClient = getPublicClient(chainId);

    // Check if the proposal already exists in ActionLedger on-chain
    let existsOnChain = true;
    try {
      await publicClient.readContract({
        address: ledgerAddress,
        abi: ACTION_LEDGER_ABI,
        functionName: 'getAction',
        args: [actionId],
      });
    } catch {
      existsOnChain = false;
    }

    // If not proposed on-chain yet, check if current wallet is an active agent to propose first
    if (!existsOnChain) {
      const isAgent = await publicClient
        .readContract({
          address: registryAddress,
          abi: AGENT_REGISTRY_ABI,
          functionName: 'isAgentActive',
          args: [address],
        })
        .catch(() => false);

      if (!isAgent || !fallbackProposal) {
        throw new Error(
          'Action is not yet registered on the on-chain ActionLedger. Start the Hardhat node, ensure contracts are deployed, or switch to a registered Agent wallet (Hardhat Account #0).'
        );
      }

      const opHash = keccak256(toBytes(fallbackProposal.operationType));
      const proposeTxHash = await walletClient.writeContract({
        address: ledgerAddress,
        abi: ACTION_LEDGER_ABI,
        functionName: 'proposeAction',
        args: [
          actionId,
          opHash,
          fallbackProposal.targetAddress as `0x${string}`,
          BigInt(fallbackProposal.valueWei || '0'),
          (fallbackProposal.callData || '0x') as `0x${string}`,
        ],
        account: address,
      });
      await publicClient.waitForTransactionReceipt({ hash: proposeTxHash });
    }

    // Submit human authorization & smart contract execution
    const hash = await walletClient.writeContract({
      address: ledgerAddress,
      abi: ACTION_LEDGER_ABI,
      functionName: 'approveAndExecuteAction',
      args: [actionId],
      account: address,
      value: valueWei,
    });

    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    await updateBalance(address, chainId);

    return {
      hash,
      blockNumber: Number(receipt.blockNumber),
      gasUsed: receipt.gasUsed.toString(),
    };
  };

  return (
    <Web3Context.Provider
      value={{
        address,
        chainId,
        isConnected: !!address,
        isConnecting,
        balance,
        connectWallet,
        disconnectWallet,
        switchNetwork,
        approveAndExecuteOnChain,
      }}
    >
      {children}
    </Web3Context.Provider>
  );
};

export const useWeb3 = () => {
  const context = useContext(Web3Context);
  if (!context) throw new Error('useWeb3 must be used within a Web3Provider');
  return context;
};
