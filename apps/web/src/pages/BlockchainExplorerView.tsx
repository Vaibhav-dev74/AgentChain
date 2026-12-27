import React, { useState } from 'react';
import { Compass, ExternalLink, ShieldCheck, Box, CheckCircle, Activity, Copy, Check } from 'lucide-react';
import { useWeb3 } from '../context/Web3Context';
import { getBlockExplorerUrl } from '../lib/contracts';

interface ExplorerProps {
  explorerData: any;
}

export const BlockchainExplorerView: React.FC<ExplorerProps> = ({ explorerData }) => {
  const { address, chainId, balance } = useWeb3();
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const contracts = explorerData?.contracts || [];
  const transactions = explorerData?.recent_transactions || [];
  const events = explorerData?.recent_events || [];

  const handleCopy = (val: string) => {
    navigator.clipboard?.writeText(val);
    setCopiedId(val);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="space-y-6">
      {/* Title */}
      <div>
        <div className="flex items-center space-x-2 text-cyan-400 text-xs font-semibold uppercase tracking-wider mb-1">
          <Compass className="w-4 h-4" />
          <span>Real-time On-Chain Explorer</span>
        </div>
        <h2 className="text-2xl font-bold text-white tracking-tight">EVM Telemetry & Event Ledger</h2>
        <p className="text-sm text-slate-400">
          Inspect deployed smart contracts, verified transactions, block heights, and indexed smart contract events.
        </p>
      </div>

      {/* Network & Connected Signer Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-[#0e1424] border border-slate-800 rounded-2xl p-5 space-y-1">
          <span className="text-xs text-slate-500 font-medium">Network Environment</span>
          <div className="text-lg font-bold text-white flex items-center space-x-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse"></span>
            <span>{explorerData?.network_name || 'AgentChain Local EVM'}</span>
          </div>
          <p className="text-xs text-slate-400 font-mono">Chain ID: {explorerData?.chain_id || 31337}</p>
        </div>

        <div className="bg-[#0e1424] border border-slate-800 rounded-2xl p-5 space-y-1">
          <span className="text-xs text-slate-500 font-medium">Latest Scanned Block</span>
          <div className="text-lg font-bold text-cyan-400 font-mono">
            #{explorerData?.latest_block ?? 0}
          </div>
          <p className="text-xs text-slate-400">Live RPC node telemetry</p>
        </div>

        <div className="bg-[#0e1424] border border-slate-800 rounded-2xl p-5 space-y-1">
          <span className="text-xs text-slate-500 font-medium">Active Operator Wallet</span>
          <div className="text-sm font-bold text-slate-200 font-mono truncate">
            {address || 'Wallet not connected'}
          </div>
          <p className="text-xs text-emerald-400 font-mono">{balance} ETH</p>
        </div>
      </div>

      {/* Deployed Smart Contracts */}
      <div className="bg-[#0e1424] border border-slate-800 rounded-2xl p-6">
        <h3 className="font-semibold text-base text-white mb-4 flex items-center space-x-2">
          <ShieldCheck className="w-4 h-4 text-cyan-400" />
          <span>Core Governance Contracts</span>
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {contracts.map((c: any, idx: number) => {
            const url = getBlockExplorerUrl(c.chain_id, 'address', c.address);
            return (
              <div
                key={idx}
                className="p-4 rounded-xl bg-slate-900/60 border border-slate-800/80 flex items-center justify-between gap-3"
              >
                <div className="truncate">
                  <span className="text-xs font-semibold text-white block">{c.name}</span>
                  <span className="font-mono text-xs text-slate-400">{c.address}</span>
                </div>
                {url ? (
                  <a
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    className="p-2 rounded-lg bg-slate-800 text-slate-400 hover:text-cyan-400 transition-colors shrink-0"
                    title="View on Block Explorer"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </a>
                ) : (
                  <button
                    onClick={() => handleCopy(c.address)}
                    className="p-2 rounded-lg bg-slate-800 text-slate-400 hover:text-cyan-400 transition-colors shrink-0"
                    title="Copy Contract Address"
                  >
                    {copiedId === c.address ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Recent On-Chain Transactions */}
      <div className="bg-[#0e1424] border border-slate-800 rounded-2xl p-6">
        <h3 className="font-semibold text-base text-white mb-4 flex items-center space-x-2">
          <Box className="w-4 h-4 text-indigo-400" />
          <span>Recent Blockchain Transactions</span>
        </h3>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 font-medium pb-2">
                <th className="py-2.5 px-3">Tx Hash</th>
                <th className="py-2.5 px-3">Block</th>
                <th className="py-2.5 px-3">From</th>
                <th className="py-2.5 px-3">To (Target)</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Gas Used</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-mono">
              {transactions.map((tx: any) => {
                const url = getBlockExplorerUrl(chainId || explorerData?.chain_id, 'tx', tx.transaction_hash);
                return (
                  <tr key={tx.id} className="hover:bg-slate-900/40">
                    <td className="py-2.5 px-3 text-cyan-400 font-semibold truncate max-w-[160px]">
                      {url ? (
                        <a
                          href={url}
                          target="_blank"
                          rel="noreferrer"
                          className="hover:underline flex items-center space-x-1"
                        >
                          <span>{tx.transaction_hash.slice(0, 14)}...</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        <button
                          onClick={() => handleCopy(tx.transaction_hash)}
                          className="flex items-center space-x-1 hover:text-cyan-300"
                          title="Copy Transaction Hash"
                        >
                          <span>{tx.transaction_hash.slice(0, 14)}...</span>
                          {copiedId === tx.transaction_hash ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                        </button>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-slate-300">#{tx.block_number}</td>
                    <td className="py-2.5 px-3 text-slate-400 truncate max-w-[120px]">{tx.from_address.slice(0, 10)}...</td>
                    <td className="py-2.5 px-3 text-indigo-400 truncate max-w-[120px]">{tx.to_address.slice(0, 10)}...</td>
                    <td className="py-2.5 px-3">
                      <span className="flex items-center space-x-1 text-emerald-400">
                        <CheckCircle className="w-3 h-3" />
                        <span>{tx.status}</span>
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-400">{tx.gas_used}</td>
                  </tr>
                );
              })}
              {transactions.length === 0 && (
                <tr>
                  <td colSpan={6} className="text-center py-6 text-slate-500 font-sans">
                    No transactions indexed yet. Execute an approved proposal to generate live on-chain transactions!
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Indexed Smart Contract Events */}
      <div className="bg-[#0e1424] border border-slate-800 rounded-2xl p-6">
        <h3 className="font-semibold text-base text-white mb-4 flex items-center space-x-2">
          <Activity className="w-4 h-4 text-cyan-400" />
          <span>Indexed Smart Contract Events</span>
        </h3>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 font-medium">
                <th className="py-2.5 px-3">Event</th>
                <th className="py-2.5 px-3">Contract</th>
                <th className="py-2.5 px-3">Block</th>
                <th className="py-2.5 px-3">Tx Hash</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-mono">
              {events.map((ev: any) => (
                <tr key={ev.id} className="hover:bg-slate-900/40">
                  <td className="py-2.5 px-3 text-emerald-400 font-semibold">{ev.event_name}</td>
                  <td className="py-2.5 px-3 text-indigo-400">{ev.contract_address.slice(0, 12)}...</td>
                  <td className="py-2.5 px-3 text-slate-300">#{ev.block_number}</td>
                  <td className="py-2.5 px-3 text-cyan-400">{ev.transaction_hash.slice(0, 16)}...</td>
                </tr>
              ))}
              {events.length === 0 && (
                <tr>
                  <td colSpan={4} className="text-center py-6 text-slate-500 font-sans">
                    No contract events indexed yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
