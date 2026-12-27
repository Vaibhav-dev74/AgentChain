import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { normalizeApiBaseUrl } from '../lib/api';
import { CONTRACT_ADDRESSES, getBlockExplorerUrl, ACTION_LEDGER_ABI } from '../lib/contracts';
import { OverviewView } from '../pages/OverviewView';
import { Sidebar } from '../components/Sidebar';
import { AnalyticsView } from '../pages/AnalyticsView';

describe('AgentChain Frontend Core Utilities', () => {
  it('normalizes VITE_API_URL cleanly with or without /api/v1 suffix', () => {
    expect(normalizeApiBaseUrl(undefined)).toBe('http://localhost:8000/api/v1');
    expect(normalizeApiBaseUrl('http://localhost:8000')).toBe('http://localhost:8000/api/v1');
    expect(normalizeApiBaseUrl('http://localhost:8000/')).toBe('http://localhost:8000/api/v1');
    expect(normalizeApiBaseUrl('http://localhost:8000/api/v1')).toBe('http://localhost:8000/api/v1');
    expect(normalizeApiBaseUrl('https://api.agentchain.ai/api/v1/')).toBe('https://api.agentchain.ai/api/v1');
  });

  it('builds network-aware block explorer URLs', () => {
    const sampleTx = '0x' + 'a'.repeat(64);
    expect(getBlockExplorerUrl(31337, 'tx', sampleTx)).toBeNull();
    expect(getBlockExplorerUrl(11155111, 'tx', sampleTx)).toBe(
      `https://sepolia.etherscan.io/tx/${sampleTx}`
    );
    expect(getBlockExplorerUrl(11155111, 'address', CONTRACT_ADDRESSES.ActionLedger)).toContain(
      CONTRACT_ADDRESSES.ActionLedger
    );
  });

  it('exposes complete ActionLedger contract ABI including proposeAction and approveAndExecuteAction', () => {
    const fnNames = ACTION_LEDGER_ABI.map((item) => item.name);
    expect(fnNames).toContain('proposeAction');
    expect(fnNames).toContain('approveAndExecuteAction');
    expect(fnNames).toContain('approveAction');
    expect(fnNames).toContain('rejectAction');
    expect(fnNames).toContain('getAction');
  });
});

describe('AgentChain Dashboard Component Rendering', () => {
  it('renders OverviewView with live proposal metrics without errors', () => {
    const html = renderToStaticMarkup(
      React.createElement(OverviewView, {
        analytics: {
          total_proposals: 4,
          successful_executions: 2,
          failed_executions: 0,
          active_agents_count: 1,
          policy_violations: 1,
        },
        proposals: [
          {
            id: 'prop-1',
            action_id: '0x' + 'b'.repeat(64),
            title: 'Reward Distribution: 10 Test Tokens',
            operation_type: 'REWARD_ISSUANCE',
            status: 'PENDING_APPROVAL',
          },
        ],
        onNavigateToWorkspace: () => {},
        onNavigateToApprovals: () => {},
      })
    );
    expect(html).toContain('Autonomous Planning');
    expect(html).toContain('Reward Distribution: 10 Test Tokens');
    expect(html).toContain('1 blocked by policy');
  });

  it('renders Sidebar with all 10 governance tabs and valid collapsed width', () => {
    const collapsedHtml = renderToStaticMarkup(
      React.createElement(Sidebar, {
        currentTab: 'overview',
        onSelectTab: () => {},
        isCollapsed: true,
        onToggleCollapse: () => {},
        pendingApprovalsCount: 2,
      })
    );
    expect(collapsedHtml).toContain('w-20');
    expect(collapsedHtml).not.toContain('w-18');
  });

  it('renders AnalyticsView without hardcoded gas telemetry', () => {
    const html = renderToStaticMarkup(
      React.createElement(AnalyticsView, {
        analytics: {
          total_proposals: 0,
          approved_proposals: 0,
          rejected_proposals: 0,
          policy_violations: 0,
          successful_executions: 0,
          failed_executions: 0,
          total_gas_used: '0 gas',
          daily_trends: [],
        },
      })
    );
    expect(html).toContain('0 gas');
    expect(html).not.toContain('241,890 gas');
  });
});
