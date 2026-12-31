import { useEffect, useState } from 'react';
import { weeklyPageService } from '../services/api';
import type { AlertStatus } from '../types';

export function AlertsPage() {
  const [alerts,setAlerts]=useState<any[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  useEffect(()=>{weeklyPageService.getAlerts().then(r=>setAlerts(r.alerts)).catch(e=>setError(e.message)).finally(()=>setLoading(false));},[]);
  async function change(id:string,status:AlertStatus){try{const updated=await weeklyPageService.updateAlert(id,status);setAlerts(old=>old.map(a=>a.id===id?updated:a));}catch(e){setError(e instanceof Error?e.message:'Could not update alert');}}
  return <main className="space-y-5"><header><h1 className="text-2xl font-bold text-slate-900">Weekly Early Warning Alerts</h1><p className="text-sm text-slate-600">Alerts generated from processed weekly model predictions. Synthetic research data only; not confirmed outbreaks.</p></header>
  {error&&<p className="rounded bg-red-50 p-3 text-sm text-red-700">{error}</p>}{loading?<p>Loading alerts…</p>:alerts.length===0?<p className="rounded border bg-white p-8 text-center text-slate-600">No weekly alerts yet. Alerts appear after a complete 60-village batch is processed.</p>:<div className="overflow-x-auto rounded-lg border bg-white"><table className="w-full text-left text-sm"><thead className="bg-slate-50"><tr>{['Week','Village','District','Risk','Trigger','Status','Update'].map(x=><th className="p-3" key={x}>{x}</th>)}</tr></thead><tbody>{alerts.map(a=><tr className="border-t" key={a.id}><td className="p-3">{a.week_start}</td><td className="p-3">{a.village_name}</td><td className="p-3">{a.district}</td><td className="p-3 font-semibold">{a.predicted_risk}</td><td className="p-3">{a.trigger_summary}</td><td className="p-3">{a.status}</td><td className="p-3"><select className="rounded border p-1" value={a.status} onChange={e=>change(a.id,e.target.value as AlertStatus)}><option>New</option><option>Reviewed</option><option>Resolved</option></select></td></tr>)}</tbody></table></div>}</main>;
}