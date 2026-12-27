/**
 * AgentChain AI - Backend API Client
 */

export function normalizeApiBaseUrl(rawUrl?: string): string {
  const base = (rawUrl || 'http://localhost:8000').trim().replace(/\/+$/, '');
  return base.endsWith('/api/v1') ? base : `${base}/api/v1`;
}

const API_BASE_URL = normalizeApiBaseUrl(import.meta.env.VITE_API_URL);

class ApiClient {
  private getToken(): string | null {
    return localStorage.getItem('agentchain_jwt');
  }

  setToken(token: string) {
    localStorage.setItem('agentchain_jwt', token);
  }

  clearToken() {
    localStorage.removeItem('agentchain_jwt');
  }

  private async request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    const token = this.getToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string>),
    };

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      headers,
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.detail || `Request failed with status ${response.status}`);
    }

    return response.json();
  }

  // Auth
  async login(credentials: { username: string; password: string }) {
    const res = await this.request<{ access_token: string; user: any }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(credentials),
    });
    this.setToken(res.access_token);
    return res;
  }

  async register(data: { username: string; email: string; password: string; wallet_address?: string }) {
    const res = await this.request<{ access_token: string; user: any }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    this.setToken(res.access_token);
    return res;
  }

  async getMe() {
    return this.request<any>('/auth/me');
  }

  async connectWallet(wallet_address: string, chain_id = 31337) {
    return this.request<any>('/auth/connect-wallet', {
      method: 'POST',
      body: JSON.stringify({ wallet_address, chain_id }),
    });
  }

  // AI Agent & Proposals
  async createProposalFromPrompt(prompt: string, agent_id?: string) {
    return this.request<any>('/proposals/from-prompt', {
      method: 'POST',
      body: JSON.stringify({ prompt, agent_id }),
    });
  }

  async getProposals(status?: string) {
    const query = status ? `?status=${status}` : '';
    return this.request<any[]>(`/proposals${query}`);
  }

  async getProposal(id: string) {
    return this.request<any>(`/proposals/${id}`);
  }

  async reviewProposal(id: string, review: { action: 'APPROVE' | 'REJECT'; rejection_reason?: string; signature?: string; wallet_address?: string }) {
    return this.request<any>(`/proposals/${id}/review`, {
      method: 'POST',
      body: JSON.stringify(review),
    });
  }

  async recordExecution(id: string, record: { transaction_hash: string; block_number: number; gas_used: string; status: 'SUCCESS' | 'FAILED'; error_message?: string }) {
    return this.request<any>(`/proposals/${id}/execution`, {
      method: 'POST',
      body: JSON.stringify(record),
    });
  }

  // Policies
  async getPolicies() {
    return this.request<any[]>('/policies');
  }

  async createPolicy(policy: any) {
    return this.request<any>('/policies', {
      method: 'POST',
      body: JSON.stringify(policy),
    });
  }

  async updatePolicy(id: string, policy: any) {
    return this.request<any>(`/policies/${id}`, {
      method: 'PUT',
      body: JSON.stringify(policy),
    });
  }

  async validateAction(payload: { operation_type: string; target_address: string; amount: number; agent_address?: string }) {
    return this.request<any>('/policies/validate', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  // Agents
  async getAgents() {
    return this.request<any[]>('/agents');
  }

  async registerAgent(agent: any) {
    return this.request<any>('/agents', {
      method: 'POST',
      body: JSON.stringify(agent),
    });
  }

  async toggleAgentStatus(id: string, is_active: boolean) {
    return this.request<any>(`/agents/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active }),
    });
  }

  // Explorer & Analytics
  async getExplorerOverview() {
    return this.request<any>('/explorer/overview');
  }

  async getTransactions() {
    return this.request<any[]>('/explorer/transactions');
  }

  async getEvents() {
    return this.request<any[]>('/explorer/events');
  }

  async getAnalyticsDashboard() {
    return this.request<any>('/analytics/dashboard');
  }
}

export const api = new ApiClient();
