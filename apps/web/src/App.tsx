import React, { useState, useEffect, useCallback } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Navbar } from './components/Navbar';
import { Sidebar, NavTab } from './components/Sidebar';
import { AuthModal } from './components/AuthModal';
import { OverviewView } from './pages/OverviewView';
import { AIWorkspaceView } from './pages/AIWorkspaceView';
import { ProposalsView } from './pages/ProposalsView';
import { ApprovalCenterView } from './pages/ApprovalCenterView';
import { PolicyManagementView } from './pages/PolicyManagementView';
import { BlockchainExplorerView } from './pages/BlockchainExplorerView';
import { TransactionHistoryView } from './pages/TransactionHistoryView';
import { AnalyticsView } from './pages/AnalyticsView';
import { AgentManagementView } from './pages/AgentManagementView';
import { SettingsView } from './pages/SettingsView';
import { api } from './lib/api';
import { useAuth } from './context/AuthContext';

export const App: React.FC = () => {
  const { user } = useAuth();
  const [currentTab, setCurrentTab] = useState<NavTab>('overview');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState<boolean>(false);

  // Core Data States
  const [proposals, setProposals] = useState<any[]>([]);
  const [policies, setPolicies] = useState<any[]>([]);
  const [agents, setAgents] = useState<any[]>([]);
  const [analytics, setAnalytics] = useState<any | null>(null);
  const [explorerData, setExplorerData] = useState<any | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [apiOffline, setApiOffline] = useState<boolean>(false);

  const refreshData = useCallback(async () => {
    try {
      const results = await Promise.allSettled([
        api.getProposals(),
        api.getPolicies(),
        api.getAgents(),
        api.getAnalyticsDashboard(),
        api.getExplorerOverview(),
      ]);

      const anySuccess = results.some((r) => r.status === 'fulfilled');
      setApiOffline(!anySuccess);

      if (results[0].status === 'fulfilled') setProposals(results[0].value);
      if (results[1].status === 'fulfilled') setPolicies(results[1].value);
      if (results[2].status === 'fulfilled') setAgents(results[2].value);
      if (results[3].status === 'fulfilled') setAnalytics(results[3].value);
      if (results[4].status === 'fulfilled') setExplorerData(results[4].value);
    } catch (err) {
      console.error('Error loading data:', err);
      setApiOffline(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshData();
    const interval = setInterval(refreshData, 10000);
    return () => clearInterval(interval);
  }, [refreshData, user]);

  const handleGenerateProposal = async (prompt: string, agentId?: string) => {
    const newProposal = await api.createProposalFromPrompt(prompt, agentId);
    await refreshData();
    return newProposal;
  };

  const handleApproveProposal = async (id: string) => {
    await api.reviewProposal(id, { action: 'APPROVE' });
    await refreshData();
  };

  const handleRejectProposal = async (id: string, reason: string) => {
    await api.reviewProposal(id, { action: 'REJECT', rejection_reason: reason });
    await refreshData();
  };

  const handleExecuteProposal = async (
    id: string,
    txHash: string,
    blockNumber: number,
    gasUsed: string
  ) => {
    await api.recordExecution(id, {
      transaction_hash: txHash,
      block_number: blockNumber,
      gas_used: gasUsed,
      status: 'SUCCESS',
    });
    await refreshData();
  };

  const pendingApprovalsCount = proposals.filter((p) => p.status === 'PENDING_APPROVAL').length;

  return (
    <div className="min-h-screen bg-[#080c14] text-slate-100 flex flex-col font-sans">
      <Navbar onOpenAuth={() => setIsAuthModalOpen(true)} />

      <div className="flex flex-1 overflow-hidden">
        <Sidebar
          currentTab={currentTab}
          onSelectTab={setCurrentTab}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
          pendingApprovalsCount={pendingApprovalsCount}
        />

        <main className="flex-1 overflow-y-auto p-6 md:p-8">
          {apiOffline && !loading && (
            <div className="mb-6 p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-200 text-xs flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center space-x-2">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>
                  Backend API unreachable. Ensure <code className="font-mono text-rose-300">python main.py</code> is running on port 8000.
                </span>
              </div>
              <button
                onClick={refreshData}
                className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 font-medium transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
            </div>
          )}

          {currentTab === 'overview' && (
            <OverviewView
              analytics={analytics}
              proposals={proposals}
              onNavigateToWorkspace={() => setCurrentTab('ai-workspace')}
              onNavigateToApprovals={() => setCurrentTab('approval-center')}
            />
          )}

          {currentTab === 'ai-workspace' && (
            <AIWorkspaceView
              proposals={proposals}
              onGenerateProposal={handleGenerateProposal}
              onApprove={handleApproveProposal}
              onReject={handleRejectProposal}
              onExecute={handleExecuteProposal}
              agents={agents}
              onOpenAuth={() => setIsAuthModalOpen(true)}
            />
          )}

          {currentTab === 'proposals' && (
            <ProposalsView
              proposals={proposals}
              onApprove={handleApproveProposal}
              onReject={handleRejectProposal}
              onExecute={handleExecuteProposal}
            />
          )}

          {currentTab === 'approval-center' && (
            <ApprovalCenterView
              proposals={proposals}
              onApprove={handleApproveProposal}
              onReject={handleRejectProposal}
              onExecute={handleExecuteProposal}
            />
          )}

          {currentTab === 'policies' && (
            <PolicyManagementView
              policies={policies}
              onRefreshPolicies={refreshData}
            />
          )}

          {currentTab === 'explorer' && (
            <BlockchainExplorerView explorerData={explorerData} />
          )}

          {currentTab === 'transactions' && (
            <TransactionHistoryView
              transactions={explorerData?.recent_transactions || []}
            />
          )}

          {currentTab === 'analytics' && (
            <AnalyticsView analytics={analytics} />
          )}

          {currentTab === 'agents' && (
            <AgentManagementView
              agents={agents}
              onRefreshAgents={refreshData}
            />
          )}

          {currentTab === 'settings' && <SettingsView />}
        </main>
      </div>

      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
      />
    </div>
  );
};
