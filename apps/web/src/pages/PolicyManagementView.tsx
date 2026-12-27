import React, { useState } from 'react';
import { Plus, CheckCircle2, PauseCircle, Power, Edit2 } from 'lucide-react';
import { api } from '../lib/api';

interface PolicyManagementProps {
  policies: any[];
  onRefreshPolicies: () => void;
}

export const PolicyManagementView: React.FC<PolicyManagementProps> = ({
  policies,
  onRefreshPolicies,
}) => {
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingPolicy, setEditingPolicy] = useState<any | null>(null);
  const [editMaxAmount, setEditMaxAmount] = useState<number>(50);
  const [name, setName] = useState('');
  const [opType, setOpType] = useState('REWARD_ISSUANCE');
  const [maxAmount, setMaxAmount] = useState(50);
  const [allowedTargets, setAllowedTargets] = useState('');
  const [requiredRole, setRequiredRole] = useState('OPERATOR');
  const [cooldown, setCooldown] = useState(10);
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleCreatePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await api.createPolicy({
        name,
        operation_type: opType,
        max_amount: Number(maxAmount),
        allowed_targets: allowedTargets || '*',
        require_user_approval: true,
        required_role: requiredRole,
        cooldown_period_seconds: Number(cooldown),
        is_active: true,
        description,
      });
      setShowAddModal(false);
      setName('');
      setDescription('');
      onRefreshPolicies();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to create policy (Admin role required)');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (policy: any) => {
    setErrorMsg(null);
    try {
      await api.updatePolicy(policy.id, {
        is_active: !policy.is_active,
        change_reason: policy.is_active ? 'Policy paused by administrator' : 'Policy activated by administrator',
      });
      onRefreshPolicies();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to update policy status (Admin role required)');
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPolicy) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await api.updatePolicy(editingPolicy.id, {
        max_amount: Number(editMaxAmount),
        change_reason: `Adjusted max transaction limit to ${editMaxAmount}`,
      });
      setEditingPolicy(null);
      onRefreshPolicies();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to update policy limit (Admin role required)');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Title & Add Button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-white tracking-tight">Policy Management & Rules Engine</h2>
          <p className="text-sm text-slate-400">
            Define mathematical risk bounds, maximum transaction limits, and address whitelists enforced on-chain.
          </p>
        </div>
        <button
          onClick={() => setShowAddModal(true)}
          className="flex items-center space-x-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-gradient-to-r from-indigo-600 to-cyan-600 hover:from-indigo-500 hover:to-cyan-500 text-white shadow-glow-cyan transition-all shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Add Governance Rule</span>
        </button>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center justify-between">
          <span>{errorMsg}</span>
          <button onClick={() => setErrorMsg(null)} className="text-rose-400 hover:text-white">
            Dismiss
          </button>
        </div>
      )}

      {/* Policies Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {policies.map((p) => (
          <div
            key={p.id}
            className="bg-[#0e1424] border border-slate-800 rounded-2xl p-5 hover:border-slate-700/80 transition-all space-y-4"
          >
            <div className="flex items-start justify-between">
              <div>
                <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-cyan-950/50 text-cyan-400 border border-cyan-800/40">
                  {p.operation_type}
                </span>
                <h3 className="font-semibold text-base text-white mt-1.5">{p.name}</h3>
              </div>
              <span className="text-[11px] font-mono text-slate-400 bg-slate-900 px-2 py-0.5 rounded border border-slate-800">
                v{p.version}
              </span>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">{p.description || 'Configured governance rule.'}</p>

            <div className="grid grid-cols-2 gap-3 p-3 bg-slate-900/60 rounded-xl border border-slate-800/80 text-xs">
              <div>
                <span className="text-slate-500 block text-[11px]">Maximum Amount</span>
                <span className="font-semibold text-white">{p.max_amount} Tokens / ETH</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[11px]">Required Role</span>
                <span className="font-semibold text-indigo-400 font-mono">{p.required_role}</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[11px]">Cooldown Period</span>
                <span className="font-semibold text-slate-300">{p.cooldown_period_seconds} seconds</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[11px]">Approval Required</span>
                <span className={`font-semibold ${p.require_user_approval ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {p.require_user_approval ? 'Yes (Strict)' : 'Optional'}
                </span>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span className="font-mono text-[11px] truncate max-w-[200px]">
                Targets: {p.allowed_targets === '*' ? 'Unrestricted (*)' : p.allowed_targets ? `${p.allowed_targets.slice(0, 14)}...` : 'None'}
              </span>
              <div className="flex items-center space-x-2">
                {p.is_active ? (
                  <span className="flex items-center space-x-1 text-emerald-400 text-[11px]">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Active</span>
                  </span>
                ) : (
                  <span className="flex items-center space-x-1 text-slate-500 text-[11px]">
                    <PauseCircle className="w-3.5 h-3.5" />
                    <span>Paused</span>
                  </span>
                )}
                <button
                  onClick={() => {
                    setEditingPolicy(p);
                    setEditMaxAmount(p.max_amount);
                  }}
                  className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-cyan-400 border border-slate-800 transition-colors"
                  title="Edit Maximum Limit"
                >
                  <Edit2 className="w-3 h-3" />
                </button>
                <button
                  onClick={() => handleToggleActive(p)}
                  className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-amber-400 border border-slate-800 transition-colors"
                  title={p.is_active ? 'Pause Rule' : 'Activate Rule'}
                >
                  <Power className="w-3 h-3" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Add Policy Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="bg-[#0f172a] border border-slate-800 rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <h3 className="font-bold text-lg text-white">Create New Governance Rule</h3>
            <form onSubmit={handleCreatePolicy} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Policy Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Treasury Reward Limit"
                  className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Operation Type</label>
                  <select
                    value={opType}
                    onChange={(e) => setOpType(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none"
                  >
                    <option value="REWARD_ISSUANCE">REWARD_ISSUANCE</option>
                    <option value="TOKEN_TRANSFER">TOKEN_TRANSFER</option>
                    <option value="POLICY_UPDATE">POLICY_UPDATE</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Max Amount</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    required
                    value={maxAmount}
                    onChange={(e) => setMaxAmount(Number(e.target.value))}
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Required Role</label>
                  <select
                    value={requiredRole}
                    onChange={(e) => setRequiredRole(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none"
                  >
                    <option value="OPERATOR">OPERATOR</option>
                    <option value="ADMIN">ADMIN</option>
                    <option value="AUDITOR">AUDITOR</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Cooldown (Seconds)</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={cooldown}
                    onChange={(e) => setCooldown(Number(e.target.value))}
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Allowed Target Address (or * for unrestricted)</label>
                <input
                  type="text"
                  value={allowedTargets}
                  onChange={(e) => setAllowedTargets(e.target.value)}
                  placeholder="0x... or *"
                  className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Description</label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Policy explanation and constraints..."
                  rows={2}
                  className="w-full bg-slate-900 border border-slate-800 rounded-xl p-3 text-xs text-white focus:outline-none resize-none"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-xl text-xs text-slate-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-indigo-600 to-cyan-600 text-white disabled:opacity-50"
                >
                  {submitting ? 'Creating...' : 'Deploy Policy'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Policy Limit Modal */}
      {editingPolicy && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="bg-[#0f172a] border border-slate-800 rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <h3 className="font-bold text-lg text-white">Update Policy Limit</h3>
            <p className="text-xs text-slate-400">
              Updating <span className="text-cyan-400 font-semibold">{editingPolicy.name}</span> will increment its version history cleanly.
            </p>
            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Maximum Amount (Tokens / ETH)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  required
                  value={editMaxAmount}
                  onChange={(e) => setEditMaxAmount(Number(e.target.value))}
                  className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div className="flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setEditingPolicy(null)}
                  className="px-4 py-2 rounded-xl text-xs text-slate-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-indigo-600 to-cyan-600 text-white disabled:opacity-50"
                >
                  {submitting ? 'Saving...' : 'Save Revision'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
