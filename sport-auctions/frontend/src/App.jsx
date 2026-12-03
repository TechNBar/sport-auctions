import React, { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { Gavel, Tv, Smartphone, Radio, UserPlus, Copy, Check, Ticket } from 'lucide-react';

const getApiUrl = () => {
  if (typeof window !== 'undefined' && window.__API_URL__) {
    return window.__API_URL__;
  }
  if (typeof process !== 'undefined' && process.env?.VITE_API_URL) {
    return process.env.VITE_API_URL;
  }
  return 'http://localhost:8000';
};

const API_URL = getApiUrl();
const socket = io(API_URL, { transports: ['websocket', 'polling'], autoConnect: false });

const FALLBACK_PRESETS = {
  cricket: { name: 'Cricket', roles: ['Batsman', 'Bowler', 'All-Rounder', 'Wicketkeeper'], min_squad: 11, max_squad: 15 },
  kabaddi: { name: 'Kabaddi', roles: ['Raider', 'Left Corner', 'Right Cover', 'All-Rounder'], min_squad: 7, max_squad: 12 },
  football: { name: 'Football', roles: ['Striker', 'Midfielder', 'Defender', 'Goalkeeper'], min_squad: 11, max_squad: 16 },
  volleyball: { name: 'Volleyball', roles: ['Spiker', 'Setter', 'Libero', 'Blocker'], min_squad: 6, max_squad: 12 },
  badminton: { name: 'Badminton', roles: ['Singles Specialist', 'Doubles Specialist', 'Mixed Doubles'], min_squad: 4, max_squad: 8 },
};

const FALLBACK_STATE = {
  tournament_id: 'sport-auctions-2026',
  title: 'Sport Auctions',
  sport: 'cricket',
  base_price: 1000,
  teams: [
    { id: 'T1', name: 'Royal Strikers', pin: '1111', purse: 50000, players: [] },
    { id: 'T2', name: 'Thunder Titans', pin: '2222', purse: 50000, players: [] },
    { id: 'T3', name: 'Metro Warriors', pin: '3333', purse: 50000, players: [] },
    { id: 'T4', name: 'Apex Challengers', pin: '4444', purse: 50000, players: [] },
  ],
  players: [
    { id: 'P1', name: 'Rohit Sharma', role: 'Batsman', base_price: 2000, photo: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Rohit', status: 'pending' },
    { id: 'P2', name: 'Pardeep Narwal', role: 'Raider', base_price: 1500, photo: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Pardeep', status: 'pending' },
    { id: 'P3', name: 'Sunil Chhetri', role: 'Striker', base_price: 2000, photo: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Sunil', status: 'pending' },
  ],
  registrations: [],
  current_player: { id: 'P1', name: 'Rohit Sharma', role: 'Batsman', base_price: 2000, photo: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Rohit', status: 'pending' },
  current_bid: 2000,
  leading_team_id: null,
  leading_team_name: null,
  last_action: null,
};

export default function App() {
  const [state, setState] = useState(null);
  const [presets, setPresets] = useState(FALLBACK_PRESETS);
  const [isOfflineDemo, setIsOfflineDemo] = useState(false);
  const [view, setView] = useState('admin');
  const [selectedTeamId, setSelectedTeamId] = useState('T1');
  const [pinInput, setPinInput] = useState('');
  const [unlockedTeam, setUnlockedTeam] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [copied, setCopied] = useState(false);

  // Registration Form State
  const [regName, setRegName] = useState('');
  const [regMobile, setRegMobile] = useState('');
  const [regRole, setRegRole] = useState('');
  const [regBase, setRegBase] = useState(1000);
  const [regUtr, setRegUtr] = useState('');
  const [draftPass, setDraftPass] = useState(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const initialView = params.get('view');
    if (initialView) setView(initialView);

    let isMounted = true;

    fetch(`${API_URL}/api/state`)
      .then((res) => {
        if (!res.ok) throw new Error('Backend offline');
        return res.json();
      })
      .then((data) => {
        if (!isMounted) return;
        setState(data.state);
        setPresets(data.presets || FALLBACK_PRESETS);
        setIsOfflineDemo(false);
        socket.connect();
      })
      .catch(() => {
        if (!isMounted) return;
        // Gracefully fall back to local preview mode when localhost:8000 is not running
        setState(FALLBACK_STATE);
        setPresets(FALLBACK_PRESETS);
        setIsOfflineDemo(true);
      });

    socket.on('state_update', (newState) => setState(newState));
    socket.on('bid_error', (err) => {
      setErrorMsg(err.message);
      setTimeout(() => setErrorMsg(''), 3000);
    });

    return () => {
      isMounted = false;
      socket.off('state_update');
      socket.off('bid_error');
      socket.disconnect();
    };
  }, []);

  useEffect(() => {
    if (view === 'obs') document.documentElement.classList.add('obs-mode');
    else document.documentElement.classList.remove('obs-mode');
  }, [view]);

  if (!state) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 text-amber-400 text-xl font-bold">
        Connecting to Sport Auctions Live Server...
      </div>
    );
  }

  const currentPreset = presets[state.sport] || { roles: ['Player'], min_squad: 7, max_squad: 15 };
  const publicRegUrl = `${window.location.origin}/?view=register`;

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    const payload = {
      name: regName,
      mobile: regMobile,
      sport: state.sport,
      role: regRole || currentPreset.roles[0],
      base_price: Number(regBase),
      utr: regUtr || 'FREE-ENTRY',
    };

    if (isOfflineDemo) {
      const mockPass = {
        reg_id: `PASS-${Math.floor(100 + Math.random() * 899)}`,
        ...payload,
        photo: `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(regName)}`,
        status: 'pending_approval',
      };
      setState((prev) => ({
        ...prev,
        registrations: [mockPass, ...(prev.registrations || [])],
      }));
      setDraftPass(mockPass);
      setRegName('');
      setRegMobile('');
      setRegUtr('');
      return;
    }

    try {
      const res = await fetch(`${API_URL}/api/register-player`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      setDraftPass(data);
      setRegName('');
      setRegMobile('');
      setRegUtr('');
    } catch {
      setErrorMsg('Failed to reach server for registration.');
    }
  };

  const handleApprove = async (regId) => {
    if (isOfflineDemo) {
      const target = (state.registrations || []).find((r) => r.reg_id === regId);
      if (!target) return;
      const newPlayer = {
        id: `P${Date.now()}`,
        name: target.name,
        role: target.role,
        base_price: target.base_price,
        photo: target.photo,
        status: 'pending',
      };
      setState((prev) => ({
        ...prev,
        registrations: prev.registrations.map((r) =>
          r.reg_id === regId ? { ...r, status: 'approved' } : r
        ),
        players: [newPlayer, ...prev.players],
      }));
      return;
    }

    try {
      await fetch(`${API_URL}/api/approve-registration/${regId}`, { method: 'POST' });
    } catch {
      setErrorMsg('Failed to approve player.');
    }
  };

  const triggerBid = (teamId, increment) => {
    if (!isOfflineDemo) {
      socket.emit('place_bid', { team_id: teamId, increment });
      return;
    }
    const team = state.teams.find((t) => t.id === teamId);
    if (!team || !state.current_player || state.last_action) return;
    const nextBid = state.leading_team_id === null ? state.current_bid : state.current_bid + increment;
    if (nextBid > team.purse) {
      setErrorMsg(`${team.name} exceeds available purse!`);
      setTimeout(() => setErrorMsg(''), 3000);
      return;
    }
    setState((prev) => ({
      ...prev,
      current_bid: nextBid,
      leading_team_id: team.id,
      leading_team_name: team.name,
    }));
  };

  const triggerHammer = (decision) => {
    if (!isOfflineDemo) {
      socket.emit('hammer_decision', { decision });
      return;
    }
    const player = state.current_player;
    if (!player) return;
    if (decision === 'SOLD' && state.leading_team_id) {
      setState((prev) => ({
        ...prev,
        teams: prev.teams.map((t) =>
          t.id === prev.leading_team_id
            ? { ...t, purse: t.purse - prev.current_bid, players: [...t.players, { ...player, sold_price: prev.current_bid }] }
            : t
        ),
        players: prev.players.map((p) =>
          p.id === player.id ? { ...p, status: 'sold', sold_to: prev.leading_team_name, sold_price: prev.current_bid } : p
        ),
        last_action: 'SOLD',
      }));
    } else {
      setState((prev) => ({
        ...prev,
        players: prev.players.map((p) => (p.id === player.id ? { ...p, status: 'unsold' } : p)),
        last_action: 'UNSOLD',
      }));
    }
  };

  const triggerNominate = (playerId) => {
    if (!isOfflineDemo) {
      socket.emit('nominate_player', { player_id: playerId });
      return;
    }
    const player = state.players.find((p) => p.id === playerId);
    if (!player) return;
    setState((prev) => ({
      ...prev,
      current_player: player,
      current_bid: player.base_price,
      leading_team_id: null,
      leading_team_name: null,
      last_action: null,
    }));
  };

  if (view === 'obs') {
    const cp = state.current_player;
    if (!cp) return null;
    return (
      <div className="fixed bottom-6 left-6 right-6 flex items-center justify-between bg-slate-950/95 border-2 border-amber-400 rounded-2xl px-6 py-4 shadow-2xl">
        <div className="flex items-center gap-4">
          <img src={cp.photo} alt={cp.name} className="w-16 h-16 rounded-full bg-slate-800 border-2 border-amber-400" />
          <div>
            <span className="text-xs uppercase tracking-widest bg-amber-400 text-slate-950 font-black px-2 py-0.5 rounded">
              {state.sport} • {cp.role}
            </span>
            <h2 className="text-2xl font-black text-white mt-1">{cp.name}</h2>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right">
            <div className="text-xs text-slate-400 uppercase">Current Bid</div>
            <div className="text-3xl font-black text-amber-400">₹{state.current_bid.toLocaleString()}</div>
            <div className="text-sm font-bold text-emerald-400">
              {state.last_action ? `HAMMER: ${state.last_action}` : state.leading_team_name || 'Opening Bid'}
            </div>
          </div>
          <img src="/logo.png" alt="Sport Auctions" className="w-14 h-14 rounded-xl border border-amber-400/60" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <nav className="border-b border-slate-800 bg-slate-900 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <img src="/logo.png" alt="Sport Auctions" className="w-10 h-10 rounded-lg border border-amber-400/50" />
          <div>
            <div className="font-black uppercase text-white tracking-wide">Sport Auctions</div>
            <div className="text-[11px] font-bold text-amber-400 uppercase">{state.sport} Arena</div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button onClick={() => setView('admin')} className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 ${view === 'admin' ? 'bg-amber-400 text-slate-950' : 'bg-slate-800'}`}>
            <Gavel className="w-4 h-4" /> Admin
          </button>
          <button onClick={() => setView('projector')} className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 ${view === 'projector' ? 'bg-amber-400 text-slate-950' : 'bg-slate-800'}`}>
            <Tv className="w-4 h-4" /> Projector
          </button>
          <button onClick={() => setView('mobile')} className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 ${view === 'mobile' ? 'bg-amber-400 text-slate-950' : 'bg-slate-800'}`}>
            <Smartphone className="w-4 h-4" /> Mobile Bid
          </button>
          <button onClick={() => setView('register')} className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 ${view === 'register' ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-emerald-300'}`}>
            <UserPlus className="w-4 h-4" /> Registration Link
          </button>
          <a href="?view=obs" target="_blank" rel="noreferrer" className="px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 bg-purple-600">
            <Radio className="w-4 h-4" /> OBS URL
          </a>
        </div>
      </nav>

      {errorMsg && <div className="bg-red-600 text-white text-center py-2 font-bold">{errorMsg}</div>}
      {isOfflineDemo && (
        <div className="bg-amber-500/15 border-b border-amber-500/30 text-amber-300 text-center py-1.5 text-xs font-semibold">
          Preview Sandbox Mode (Local Demo State) — Automatically connects to your live API once deployed on Render & Vercel.
        </div>
      )}

      {view === 'register' && (
        <div className="max-w-4xl mx-auto p-6 grid md:grid-cols-2 gap-6">
          <form onSubmit={handleRegisterSubmit} className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-black text-amber-400">Player Registration</h2>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(publicRegUrl);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }}
                className="text-xs bg-slate-800 px-3 py-1.5 rounded-lg flex items-center gap-1"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy Link'}
              </button>
            </div>
            <input required placeholder="Full Name" value={regName} onChange={(e) => setRegName(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-sm" />
            <input required maxLength={10} placeholder="10-Digit Mobile Number" value={regMobile} onChange={(e) => setRegMobile(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-sm" />
            <select value={regRole} onChange={(e) => setRegRole(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-sm">
              {currentPreset.roles.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
            <input type="number" placeholder="Base Price" value={regBase} onChange={(e) => setRegBase(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-sm" />
            <input placeholder="UPI UTR Ref (Optional)" value={regUtr} onChange={(e) => setRegUtr(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-sm" />
            <button type="submit" className="w-full bg-emerald-500 text-slate-950 font-black py-3 rounded-xl">Submit & Get Draft Pass</button>

            {draftPass && (
              <div className="bg-slate-950 border border-amber-400 rounded-xl p-4 flex items-center gap-3">
                <Ticket className="w-6 h-6 text-amber-400" />
                <div>
                  <div className="text-xs font-black text-amber-400">PASS #{draftPass.reg_id}</div>
                  <div className="font-bold">{draftPass.name} ({draftPass.role})</div>
                </div>
              </div>
            )}
          </form>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-3">
            <h3 className="font-black text-amber-400">Pending Approvals ({state.registrations?.length || 0})</h3>
            {(state.registrations || []).map((r) => (
              <div key={r.reg_id} className="bg-slate-950 p-3 rounded-xl border border-slate-800 flex items-center justify-between">
                <div>
                  <div className="font-bold text-sm">{r.name} ({r.role})</div>
                  <div className="text-xs text-slate-400">{r.reg_id} • {r.mobile} • UTR: {r.utr}</div>
                </div>
                {r.status === 'pending_approval' ? (
                  <button onClick={() => handleApprove(r.reg_id)} className="bg-emerald-500 text-slate-950 text-xs font-black px-3 py-1.5 rounded-lg">
                    Approve
                  </button>
                ) : (
                  <span className="text-xs text-emerald-400 font-bold">Approved</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {view === 'projector' && (
        <div className="max-w-6xl mx-auto p-6">
          {state.current_player ? (
            <div className="bg-slate-900 border-2 border-amber-500/40 rounded-3xl p-8 grid md:grid-cols-2 gap-8 items-center">
              <div className="text-center">
                <img src={state.current_player.photo} alt={state.current_player.name} className="w-48 h-48 mx-auto rounded-2xl border-4 border-amber-400" />
                <h1 className="text-4xl font-black mt-4">{state.current_player.name}</h1>
                <p className="text-amber-400 font-bold">{state.current_player.role}</p>
              </div>
              <div className="bg-slate-950 rounded-2xl p-8 text-center">
                <div className="text-sm text-slate-400 uppercase">Current Bid</div>
                <div className="text-6xl font-black text-amber-400 my-3">₹{state.current_bid.toLocaleString()}</div>
                <div className="text-xl font-bold text-emerald-400">
                  {state.last_action ? `HAMMER: ${state.last_action}` : state.leading_team_name || 'Awaiting Opening Bid'}
                </div>
              </div>
            </div>
          ) : (
            <div className="text-center py-24 text-slate-500 text-2xl font-bold">Waiting for next player...</div>
          )}
        </div>
      )}

      {view === 'mobile' && (
        <div className="max-w-md mx-auto p-6">
          {!unlockedTeam ? (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
              <h2 className="text-xl font-black">Franchise PIN Login</h2>
              <select value={selectedTeamId} onChange={(e) => setSelectedTeamId(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-lg p-3">
                {state.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              <input type="password" placeholder="PIN (1111, 2222...)" value={pinInput} onChange={(e) => setPinInput(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-lg p-3" />
              <button
                onClick={() => {
                  const found = state.teams.find((t) => t.id === selectedTeamId && t.pin === pinInput);
                  if (found) setUnlockedTeam(found.id);
                  else setErrorMsg('Invalid PIN');
                }}
                className="w-full bg-amber-400 text-slate-950 font-black py-3 rounded-lg"
              >
                Enter Bidding Desk
              </button>
            </div>
          ) : (
            (() => {
              const myTeam = state.teams.find((t) => t.id === unlockedTeam);
              const isLeading = state.leading_team_id === myTeam.id;
              return (
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 text-center">
                  <h2 className="text-xl font-black">{myTeam.name} • Purse ₹{myTeam.purse.toLocaleString()}</h2>
                  {state.current_player && (
                    <>
                      <div className="text-2xl font-black">{state.current_player.name}</div>
                      <div className="text-4xl font-black text-amber-400">₹{state.current_bid.toLocaleString()}</div>
                      <div className="grid grid-cols-2 gap-3">
                        <button disabled={isLeading || !!state.last_action} onClick={() => triggerBid(myTeam.id, 500)} className="bg-emerald-500 disabled:opacity-40 text-slate-950 font-black py-4 rounded-xl">+ ₹500</button>
                        <button disabled={isLeading || !!state.last_action} onClick={() => triggerBid(myTeam.id, 1000)} className="bg-amber-400 disabled:opacity-40 text-slate-950 font-black py-4 rounded-xl">+ ₹1,000</button>
                      </div>
                    </>
                  )}
                </div>
              );
            })()
          )}
        </div>
      )}

      {view === 'admin' && (
        <div className="max-w-6xl mx-auto p-6 grid md:grid-cols-3 gap-6">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
            <h3 className="font-bold text-amber-400">1. Select Sport</h3>
            <div className="grid grid-cols-2 gap-2">
              {Object.entries(presets).map(([key, val]) => (
                <button
                  key={key}
                  onClick={() => {
                    if (isOfflineDemo) {
                      setState((prev) => ({ ...prev, sport: key }));
                    } else {
                      fetch(`${API_URL}/api/configure-sport`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sport: key }) }).catch(() => {});
                    }
                  }}
                  className={`py-2 px-3 rounded-lg text-xs font-bold ${state.sport === key ? 'bg-amber-400 text-slate-950' : 'bg-slate-800'}`}
                >
                  {val.name}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4 text-center">
            <h3 className="font-bold text-amber-400">2. Live Stage Console</h3>
            {state.current_player && (
              <>
                <div className="text-xl font-black">{state.current_player.name}</div>
                <div className="text-3xl font-black text-amber-400">₹{state.current_bid.toLocaleString()}</div>
                <div className="grid grid-cols-2 gap-2">
                  {state.teams.map((t) => (
                    <button key={t.id} onClick={() => triggerBid(t.id, 500)} className="bg-slate-800 text-xs py-2 rounded font-bold">
                      +500 {t.name}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2 pt-2">
                  <button onClick={() => triggerHammer('SOLD')} className="bg-emerald-500 text-slate-950 font-black py-2.5 rounded-xl">SOLD</button>
                  <button onClick={() => triggerHammer('UNSOLD')} className="bg-rose-600 text-white font-black py-2.5 rounded-xl">UNSOLD</button>
                </div>
              </>
            )}
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-2">
            <h3 className="font-bold text-amber-400">3. Player Pool ({state.players.length})</h3>
            {state.players.map((p) => (
              <div key={p.id} className="flex items-center justify-between bg-slate-950 p-2.5 rounded-xl border border-slate-800">
                <div className="text-xs font-bold">{p.name} ({p.role})</div>
                {p.status === 'pending' ? (
                  <button onClick={() => triggerNominate(p.id)} className="bg-amber-400 text-slate-950 text-xs font-black px-2.5 py-1 rounded">
                    Stage
                  </button>
                ) : (
                  <span className="text-[10px] uppercase font-bold text-emerald-400">{p.status}</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}