"""
Analytics and Metrics Dashboard API Endpoints
"""
from typing import List, Dict
from datetime import datetime, timezone, timedelta
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from sqlalchemy import select, func, desc

from app.db.session import get_db
from app.models.proposal import ActionProposal, ProposalExecution
from app.models.agent import Agent
from app.schemas.analytics import AnalyticsDashboardResponse, ActivityItem, TrendPoint

router = APIRouter(prefix="/analytics", tags=["Analytics"])


@router.get("/dashboard", response_model=AnalyticsDashboardResponse)
def get_analytics_dashboard(db: Session = Depends(get_db)):
    # 1. Total proposals
    total_proposals = db.execute(select(func.count(ActionProposal.id))).scalar() or 0

    # 2. Approved proposals (includes executed proposals since they were approved)
    approved_proposals = db.execute(
        select(func.count(ActionProposal.id)).where(
            ActionProposal.status.in_(["APPROVED", "EXECUTED"])
        )
    ).scalar() or 0

    # 3. Rejected proposals
    rejected_proposals = db.execute(
        select(func.count(ActionProposal.id)).where(ActionProposal.status == "REJECTED")
    ).scalar() or 0

    # 4. Policy violations
    policy_violations = db.execute(
        select(func.count(ActionProposal.id)).where(ActionProposal.status == "POLICY_VIOLATED")
    ).scalar() or 0

    # 5. Successful & Failed Executions + Real Gas Used
    executions = db.execute(select(ProposalExecution)).scalars().all()
    successful_executions = sum(1 for e in executions if e.status == "SUCCESS")
    failed_executions = sum(1 for e in executions if e.status == "FAILED")

    total_gas = 0
    for ex in executions:
        try:
            total_gas += int(str(ex.gas_used).replace(",", "").strip() or 0)
        except ValueError:
            pass
    total_gas_formatted = f"{total_gas:,} gas"

    # 6. Active Agents Count
    active_agents_count = db.execute(
        select(func.count(Agent.id)).where(Agent.is_active == True)
    ).scalar() or 0

    # 7. Recent Activity (proposals)
    recent_props = db.execute(
        select(ActionProposal).order_by(desc(ActionProposal.created_at)).limit(8)
    ).scalars().all()

    activity: List[ActivityItem] = [
        ActivityItem(
            id=p.id,
            type=p.operation_type,
            title=p.title,
            timestamp=p.created_at.isoformat(),
            status=p.status,
            tx_hash=p.action_id[:16] + "...",
        )
        for p in recent_props
    ]

    # 8. Real Daily Trends across the last 7 UTC days
    today = datetime.now(timezone.utc).date()
    start_date = today - timedelta(days=6)
    day_buckets: Dict[str, Dict[str, int]] = {}
    for i in range(7):
        d = start_date + timedelta(days=i)
        day_buckets[d.isoformat()] = {"label": d.strftime("%b %d"), "proposals": 0, "executions": 0}

    all_props = db.execute(select(ActionProposal.created_at)).scalars().all()
    for ts in all_props:
        key = ts.date().isoformat()
        if key in day_buckets:
            day_buckets[key]["proposals"] += 1

    for ex in executions:
        key = ex.created_at.date().isoformat()
        if key in day_buckets and ex.status == "SUCCESS":
            day_buckets[key]["executions"] += 1

    trends: List[TrendPoint] = [
        TrendPoint(
            date=bucket["label"],
            proposals=bucket["proposals"],
            executions=bucket["executions"],
        )
        for bucket in day_buckets.values()
    ]

    return AnalyticsDashboardResponse(
        total_proposals=total_proposals,
        approved_proposals=approved_proposals,
        rejected_proposals=rejected_proposals,
        successful_executions=successful_executions,
        failed_executions=failed_executions,
        policy_violations=policy_violations,
        active_agents_count=active_agents_count,
        total_gas_used=total_gas_formatted,
        recent_activity=activity,
        daily_trends=trends,
    )
