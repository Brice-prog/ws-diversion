"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Upload, Camera, Trophy, LineChart, ShieldCheck, MapPin, Scale, Info, CheckCircle2, XCircle } from "lucide-react";

// ---- Types ----
type Method = "weighed" | "estimated";
export type Nugget = {
  id: string;
  created_at: string; // ISO
  weight_g: number;
  method: Method;
  material_mix: string;
  notes: string;
  img_dataurl: string | null;
  postcode: string;
  geohash: string | null;
  conf: number; // 0..1
};

type AddResult = { ok: true } | { ok: false; error: string };

type IconType = React.ComponentType<{ className?: string }>;

// ---- Utilities ----
const todayISO = () => new Date().toISOString();
const uid = () => Math.random().toString(36).slice(2) + "_" + Date.now().toString(36);

// Compress images so we don't blow past localStorage limits
// Returns a small dataURL, or null if the image cannot be processed
async function compressImage(file: File, maxDim: number = 900, quality: number = 0.7): Promise<string | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0, w, h);
    const type = "image/webp";
    const dataUrl = canvas.toDataURL(type, quality);
    return dataUrl;
  } catch {
    return null;
  }
}

function formatKg(g: number) {
  const kg = g / 1000;
  return kg.toLocaleString(undefined, { maximumFractionDigits: 2 }) + " kg";
}

function weekKey(dateStr: string) {
  const d = new Date(dateStr);
  const firstJan = new Date(d.getFullYear(), 0, 1);
  const days = Math.floor((d.getTime() - firstJan.getTime()) / 86400000);
  const week = Math.ceil((days + firstJan.getDay() + 1) / 7);
  return `${d.getFullYear()}-W${week}`;
}

function dayKey(dateStr: string) {
  const d = new Date(dateStr);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

// Create a simple duplicate signature for blocking by default
function nuggetSig({ weight_g, postcode, created_at, img_dataurl }: Pick<Nugget, "weight_g" | "postcode" | "created_at" | "img_dataurl">) {
  const day = dayKey(created_at);
  const len = img_dataurl ? String(img_dataurl).length : 0;
  return `${Math.round(weight_g)}|${postcode}|${day}|${len}`;
}

// ---- Local storage model ----
const LS_KEY = "ws_nuggets_v1";
const LS_PROFILE = "ws_profile_v1";

type Profile = { name?: string; email?: string };

function loadNuggets(): Nugget[] {
  try { return JSON.parse(localStorage.getItem(LS_KEY) || "[]") as Nugget[]; } catch { return []; }
}
function saveNuggets(rows: Nugget[]) {
  localStorage.setItem(LS_KEY, JSON.stringify(rows));
}
function loadProfile(): Profile {
  try { return JSON.parse(localStorage.getItem(LS_PROFILE) || "{}") as Profile; } catch { return {}; }
}
function saveProfile(p: Profile) { localStorage.setItem(LS_PROFILE, JSON.stringify(p)); }

// ---- Components ----
function Header() {
  return (
    <header className="w-full sticky top-0 z-40 bg-white/80 backdrop-blur border-b">
      <div className="max-w-6xl mx-auto flex items-center justify-between p-4">
        <div className="flex items-center gap-3">
          <img src="https://whollyshrink.com/wp-content/uploads/2024/06/wholly-shrink-logo.png" alt="Wholly Shrink!" className="h-8 w-auto"/>
          <div className="text-xl font-semibold">Plastic Diversion Tracker · MVP</div>
        </div>
        <div className="text-sm text-gray-600">Prototype. Data stored locally.</div>
      </div>
    </header>
  );
}

function Stat({label, value, icon: Icon}: { label: string; value: string | number; icon?: IconType }) {
  return (
    <Card className="shadow-sm">
      <CardContent className="p-4 flex items-center gap-3">
        {Icon && <Icon className="h-5 w-5"/>}
        <div>
          <div className="text-sm text-gray-500">{label}</div>
          <div className="text-xl font-semibold">{value}</div>
        </div>
      </CardContent>
    </Card>
  );
}

function NuggetCard({n, onDelete}: { n: Nugget; onDelete: (id: string) => void }) {
  return (
    <Card className="overflow-hidden">
      <CardHeader className="p-4 pb-0">
        <CardTitle className="text-base flex items-center gap-2">
          <ShieldCheck className="h-4 w-4"/> Logged nugget
          <Badge variant={n.method === 'weighed' ? 'default' : 'secondary'}>{n.method}</Badge>
          <Badge variant="outline">{n.material_mix || 'mixed film'}</Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="p-4 grid md:grid-cols-3 gap-4">
        <div className="md:col-span-1">
          {n.img_dataurl ? (
            <img src={n.img_dataurl} alt="nugget" className="rounded-xl w-full object-cover max-h-56"/>
          ) : (
            <div className="h-56 rounded-xl bg-gray-100 grid place-content-center text-gray-500">No photo</div>
          )}
        </div>
        <div className="md:col-span-2 space-y-2">
          <div className="text-sm text-gray-600">{new Date(n.created_at).toLocaleString()}</div>
          <div className="text-2xl font-semibold">{formatKg(n.weight_g)}</div>
          <div className="text-sm flex items-center gap-2"><MapPin className="h-4 w-4"/> {n.postcode || 'No postcode'}</div>
          <div className="text-sm text-gray-600">Confidence: {(n.conf * 100).toFixed(0)}%</div>
          {n.notes && <div className="text-sm whitespace-pre-wrap">{n.notes}</div>}
          <div className="pt-2">
            <Button variant="destructive" size="sm" onClick={() => onDelete(n.id)}>Delete</Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function LogForm({onAdd}: { onAdd: (row: Nugget) => Promise<AddResult> }) {
  const [img, setImg] = useState<File | null>(null);
  const [weight, setWeight] = useState<number>(0);
  const [method, setMethod] = useState<Method>("weighed");
  const [mix, setMix] = useState<string>("mixed film");
  const [notes, setNotes] = useState<string>("");
  const [postcode, setPostcode] = useState<string>("");
  const [error, setError] = useState<string>("");

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");

    const weight_g = Number(weight) || 0;
    if (!postcode || postcode.trim().length === 0) {
      setError("Postcode is required.");
      return;
    }
    if (weight_g <= 0) {
      setError("Please enter a weight in grams. Estimated is fine if you do not have a scale.");
      return;
    }

    const id = uid();
    let dataurl: string | null = null;
    if (img) {
      // compress and cap size to keep under localStorage limits
      const compressed = await compressImage(img, 900, 0.7);
      if (compressed && compressed.length < 200_000) {
        dataurl = compressed;
      } else {
        // too large or failed — we save without photo
        setError("Photo was too large for browser storage, saved entry without photo.");
      }
    }

    const conf = method === 'weighed' ? 0.95 : 0.6;
    const row: Nugget = { id, created_at: todayISO(), weight_g, method, material_mix: mix, notes, img_dataurl: dataurl, postcode, geohash: null, conf };
    const res = await onAdd(row);
    if (!res?.ok) {
      setError((res as { error?: string }).error || "Could not save. Please try again.");
      return;
    }

    setImg(null); setWeight(0); setNotes(""); setPostcode(""); setMethod("weighed");
  }

  return (
    <Card className="shadow-sm">
      <CardHeader className="pb-2">
        <CardTitle className="text-lg flex items-center gap-2"><Upload className="h-5 w-5"/> Log a nugget</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <form onSubmit={handleSubmit} className="grid md:grid-cols-3 gap-4">
          <div className="md:col-span-1 space-y-2">
            <Label className="text-sm flex items-center gap-2"><Camera className="h-4 w-4"/> Photo (optional)</Label>
            <Input type="file" accept="image/*" capture="environment" onChange={(e: React.ChangeEvent<HTMLInputElement>) => setImg(e.target.files?.[0] || null)} />
            <p className="text-xs text-gray-500">Photos are compressed; very large photos are skipped to fit browser storage.</p>
          </div>
          <div className="space-y-2">
            <Label className="text-sm flex items-center gap-2"><Scale className="h-4 w-4"/> Weight in grams</Label>
            <Input type="number" min={0} value={weight} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setWeight(Number(e.target.value))} placeholder="e.g. 240" />
            <div className="flex items-center gap-2">
              <Switch checked={method === 'weighed'} onCheckedChange={(v: boolean)=> setMethod(v ? 'weighed' : 'estimated')} id="method"/>
              <Label htmlFor="method">Tick if you weighed on a scale</Label>
            </div>
          </div>
          <div className="space-y-2">
            <Label className="text-sm">Material mix</Label>
            <select className="w-full border rounded-md p-2" value={mix} onChange={(e) => setMix(e.target.value)}>
              <option>mixed film</option>
              <option>grocery bags</option>
              <option>bread bags</option>
              <option>snack wrappers</option>
              <option>cling film</option>
            </select>
            <Label className="text-sm">Postcode</Label>
            <Input required value={postcode} onChange={(e) => setPostcode(e.target.value)} placeholder="e.g. 2074" />
          </div>
          <div className="md:col-span-3 space-y-2">
            <Label className="text-sm flex items-center gap-2"><Info className="h-4 w-4"/> Notes (optional)</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Where will this be recycled, any context"/>
          </div>
          {error && (
            <div className="md:col-span-3 text-sm text-red-600 flex items-center gap-2">
              <XCircle className="h-4 w-4"/> {error}
            </div>
          )}
          <div className="md:col-span-3 flex items-center justify-between">
            <div className="text-sm text-gray-600">You can edit or delete later. Your data stays on your device in this prototype.</div>
            <Button type="submit">Save nugget</Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function Streaks({nuggets}: { nuggets: Nugget[] }) {
  const days = useMemo(() => {
    const set = new Set(nuggets.map(n => new Date(n.created_at).toDateString()));
    return set.size;
  }, [nuggets]);
  const weeks = useMemo(() => {
    const set = new Set(nuggets.map(n => weekKey(n.created_at)));
    return set.size;
  }, [nuggets]);
  return (
    <div className="grid md:grid-cols-3 gap-3">
      <Stat label="Active days" value={days} icon={Trophy}/>
      <Stat label="Active weeks" value={weeks} icon={LineChart}/>
      <Stat label="Nuggets logged" value={nuggets.length} icon={ShieldCheck}/>
    </div>
  );
}

function Leaderboard({nuggets}: { nuggets: Nugget[] }) {
  const byPostcode = useMemo(() => {
    const sums: Record<string, number> = {};
    for (const n of nuggets) {
      const k = n.postcode || "Unknown";
      sums[k] = (sums[k] || 0) + n.weight_g;
    }
    return Object.entries(sums).sort((a,b) => b[1]-a[1]);
  }, [nuggets]);

  const total = nuggets.reduce((a,b)=> a+b.weight_g, 0);

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-lg">Local leaderboard</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {byPostcode.slice(0,10).map(([pc, g], i) => (
          <div key={pc} className="flex items-center gap-3">
            <div className="w-6 text-right text-sm">{i+1}</div>
            <div className="flex-1">
              <div className="flex items-center justify-between text-sm">
                <div className="font-medium">Postcode {pc}</div>
                <div>{formatKg(g)}</div>
              </div>
              <Progress value={total ? (g/total)*100 : 0} />
            </div>
          </div>
        ))}
        {byPostcode.length === 0 && <div className="text-sm text-gray-600">No entries yet.</div>}
      </CardContent>
    </Card>
  );
}

function ShareStrip({ total_g, count, daysStreak, weeksStreak }: { total_g: number; count: number; daysStreak: number; weeksStreak: number }) {
  const [copied, setCopied] = useState(false);
  const msg = `I have diverted ${formatKg(total_g)} across ${count} nuggets. Streaks: ${daysStreak} days, ${weeksStreak} weeks with @WhollyShrink. Join me.`;
  return (
    <div className="flex items-center gap-3">
      <Button onClick={async ()=> { await navigator.clipboard.writeText(msg); setCopied(true); setTimeout(()=> setCopied(false), 2000); }}>Copy share text</Button>
      {copied && <span className="text-sm text-green-700">Copied</span>}
    </div>
  );
}

// ---- Self tests ----
function SelfTests() {
  const [results, setResults] = useState<{ name: string; pass: boolean; details?: string }[]>([]);
  function assert(name: string, cond: unknown, details: string = "") { return { name, pass: !!cond, details }; }
  function run() {
    const out: { name: string; pass: boolean; details?: string }[] = [];
    try {
      const a = uid(); const b = uid();
      out.push(assert("uid returns unique values", a !== b));
      const f = formatKg(1500); const numeric = parseFloat(String(f).replace(/[^0-9.\-]/g, ""));
      out.push(assert("formatKg(1500) ≈ 1.5", Math.abs(numeric - 1.5) < 0.01, `got ${f}`));
      const wk = weekKey("2025-01-01"); out.push(assert("weekKey format YYYY-W#", /^\d{4}-W\d+$/.test(wk), `got ${wk}`));
      // nuggetSig stability and sensitivity
      const base: Nugget = { id: "x", created_at: "2025-08-10T10:00:00Z", weight_g: 240, method: "weighed", material_mix: "mixed film", notes: "", img_dataurl: null, postcode: "2074", geohash: null, conf: 0.9 };
      const s1 = nuggetSig(base); const s2 = nuggetSig({ ...base });
      out.push(assert("nuggetSig identical for identical inputs", s1 === s2));
      const s3 = nuggetSig({ ...base, postcode: "2075" });
      out.push(assert("nuggetSig changes with postcode", s1 !== s3));
    } catch (e) {
      out.push({ name: "unexpected error in tests", pass: false, details: String(e) });
    }
    setResults(out);
  }
  useEffect(() => { run(); }, []);
  const passed = results.filter(r => r.pass).length;
  return (
    <Card className="bg-white">
      <CardHeader className="pb-2"><CardTitle className="text-lg">Self tests</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div className="flex items-center gap-2">
          <div className="font-medium">Results:</div>
          <div>{passed}/{results.length} passed</div>
          <Button variant="secondary" size="sm" onClick={run}>Run tests</Button>
        </div>
        <div className="space-y-2">
          {results.map((r, idx) => (
            <div key={idx} className="flex items-center gap-2">
              {r.pass ? (<CheckCircle2 className="h-4 w-4 text-green-600"/>) : (<XCircle className="h-4 w-4 text-red-600"/>)}
              <div className="font-medium">{r.name}</div>
              {r.details && <div className="text-gray-600">{r.details}</div>}
            </div>
          ))}
          {results.length === 0 && <div>No tests run yet.</div>}
        </div>
      </CardContent>
    </Card>
  );
}

export default function App() {
  // Hydration-safe mount flag prevents SSR/CSR mismatches on first paint
  const [mounted, setMounted] = useState(false);
  const [nuggets, setNuggets] = useState<Nugget[]>([]);
  const [profile, setProfile] = useState<Profile>({});
  const [admin, setAdmin] = useState<boolean>(false);
  const [storageError, setStorageError] = useState<string>("");

  useEffect(() => {
    setMounted(true);
    // Load from localStorage only on the client after mount
    try {
      setNuggets(loadNuggets());
      setProfile(loadProfile());
    } catch {
      setNuggets([]);
      setProfile({});
    }
  }, []);

  // Save with quota handling: if quota exceeded, strip photos and retry once
  useEffect(() => {
    if (!mounted) return;
    try {
      saveNuggets(nuggets);
      setStorageError("");
    } catch (e) {
      try {
        const slim = nuggets.map(n => ({ ...n, img_dataurl: null }));
        localStorage.setItem(LS_KEY, JSON.stringify(slim));
        setNuggets(slim);
        setStorageError("Your browser storage is full. I have saved entries without photos.");
      } catch (e2) {
        setStorageError("Your browser storage is full. Please delete some entries or remove photos.");
      }
    }
  }, [mounted, nuggets]);

  useEffect(() => { if (mounted) saveProfile(profile); }, [mounted, profile]);

  // Compute memos BEFORE any conditional return to avoid hook-order changes.
  const total_g = nuggets.reduce((a,b)=> a+b.weight_g, 0);
  const activeDays = useMemo(() => new Set(nuggets.map(n => new Date(n.created_at).toDateString())).size, [nuggets]);
  const activeWeeks = useMemo(() => new Set(nuggets.map(n => weekKey(n.created_at))).size, [nuggets]);

  if (!mounted) return null; // avoid hydration diffs

  async function addNugget(row: Nugget): Promise<AddResult> {
    // Block duplicates by default
    const sig = nuggetSig(row);
    const existing = new Set(nuggets.map(n => nuggetSig(n)));
    if (existing.has(sig)) {
      return { ok: false, error: "Duplicate detected for same day, postcode and weight. Try again tomorrow or adjust entry." };
    }
    setNuggets(prev => [row, ...prev]);
    return { ok: true };
  }
  function deleteNugget(id: string) { setNuggets(prev => prev.filter(n => n.id !== id)); }

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <Header />
      <main className="max-w-6xl mx-auto p-4 space-y-6">
        {storageError && (
          <div className="p-3 rounded-lg bg-yellow-50 text-yellow-800 text-sm border border-yellow-200">
            {storageError}
          </div>
        )}

        <Card className="border-0 shadow-none bg-transparent">
          <CardContent className="p-0 grid md:grid-cols-4 gap-4">
            <Stat label="Total diverted" value={formatKg(total_g)} icon={Trophy} />
            <Stat label="Entries verified" value={`${(nuggets.filter(n=> n.method==='weighed').length)}/${nuggets.length}`} icon={ShieldCheck} />
            <Stat label="Average per nugget" value={nuggets.length? `${Math.round(total_g/nuggets.length)} g` : "0 g"} icon={LineChart} />
            <div className="p-4 border rounded-xl bg-white">
              <div className="flex items-center justify-between">
                <Label className="text-sm">Council view</Label>
                <Switch checked={admin} onCheckedChange={setAdmin} />
              </div>
              <p className="text-xs text-gray-500 mt-1">Shows postcode leaderboard suitable for council dashboards.</p>
            </div>
          </CardContent>
        </Card>

        <Tabs defaultValue="log">
          <TabsList>
            <TabsTrigger value="log">Log</TabsTrigger>
            <TabsTrigger value="me">My stats</TabsTrigger>
            <TabsTrigger value="leaders">Leaderboard</TabsTrigger>
          </TabsList>
          <TabsContent value="log" className="space-y-4">
            <LogForm onAdd={addNugget} />
            {nuggets.length > 0 && (
              <div className="grid md:grid-cols-2 gap-4">
                {nuggets.map(n => <NuggetCard key={n.id} n={n} onDelete={deleteNugget} />)}
              </div>
            )}
          </TabsContent>
          <TabsContent value="me" className="space-y-4">
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-lg">Your progress</CardTitle></CardHeader>
              <CardContent className="space-y-4">
                <Streaks nuggets={nuggets} />
                <div className="grid md:grid-cols-2 gap-4">
                  <div className="p-4 border rounded-xl bg-white space-y-2">
                    <div className="text-sm text-gray-500">Total diverted</div>
                    <div className="text-3xl font-semibold">{formatKg(total_g)}</div>
                    <ShareStrip total_g={total_g} count={nuggets.length} daysStreak={activeDays} weeksStreak={activeWeeks} />
                  </div>
                  <div className="p-4 border rounded-xl bg-white space-y-2">
                    <div className="text-sm text-gray-500">Profile</div>
                    <Input placeholder="Display name" value={profile.name || ''} onChange={e=> setProfile({...profile, name: e.target.value})} />
                    <Input placeholder="Email (for pilots)" value={profile.email || ''} onChange={e=> setProfile({...profile, email: e.target.value})} />
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
          <TabsContent value="leaders">
            <Leaderboard nuggets={nuggets} />
          </TabsContent>
        </Tabs>

        <Card className="bg-white">
          <CardHeader className="pb-2">
            <CardTitle className="text-lg">What this prototype demonstrates</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-gray-700 space-y-2">
            <ul className="list-disc pl-5 space-y-1">
              <li>Logging a nugget with optional photo and verified or estimated weight.</li>
              <li>Postcode required to support local leaderboards and council reporting.</li>
              <li>Default duplicate blocking on same day, postcode and weight.</li>
              <li>Personal stats, streaks, and share text including nuggets and streaks.</li>
              <li>Local leaderboard by postcode for council use.</li>
              <li>Local storage only. No backend. Suitable for user testing in interviews this week.</li>
            </ul>
            <div className="pt-2 text-xs text-gray-500">Next: add QR per nugget, computer vision to read scale digits, account sign-in, and cloud sync.</div>
          </CardContent>
        </Card>

        <SelfTests />

        <Card className="bg-white">
          <CardHeader className="pb-2"><CardTitle className="text-lg">Planned API sketch</CardTitle></CardHeader>
          <CardContent className="text-xs font-mono whitespace-pre-wrap">
{`POST /v1/nuggets  {weight_g, method, mix, postcode, photo, notes} -> {id, conf}`}
{`\nGET  /v1/stats/me -> {total_g, streaks, weekly}`}
{`\nGET  /v1/leaderboard?by=postcode&window=month -> [{label, total_g}]`}
{`\nPOST /v1/verify/photo {nugget_id, photo} -> {conf, hints}`}
          </CardContent>
        </Card>
      </main>
      <footer className="max-w-6xl mx-auto p-6 text-xs text-gray-500">Made for early testing. © Wholly Shrink!</footer>
    </div>
  );
}
