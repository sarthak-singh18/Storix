import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowUpRight,
  ArrowRight,
  ShieldCheck,
  GitBranch,
  Fingerprint,
  Radio,
  Terminal,
  ArrowDown,
  Check,
  Copy,
  HardDrive,
  Activity,
  Network,
  Menu,
  X,
} from 'lucide-react';
import { Logo } from '../components/UI';
import ClusterMap from '../components/ClusterMap';
import { api } from '../api';
import type { Policy } from '../types';
type Topology = {
  nodes: { id: string; state: string }[];
  policy: Policy;
  objects: number;
  virtualNodes: number;
};
const capabilities = [
  {
    icon: GitBranch,
    num: '01',
    title: 'Distributed by design.',
    text: 'A consistent hash ring places objects across independent Java processes. Virtual nodes keep ownership balanced as the cluster changes.',
    detail: '64 virtual nodes / member',
  },
  {
    icon: ShieldCheck,
    num: '02',
    title: 'Durability you can dial.',
    text: 'Choose your replication factor and read/write quorums. Every acknowledgement represents real bytes on a separate storage node.',
    detail: 'Configurable N · W · R',
  },
  {
    icon: Fingerprint,
    num: '03',
    title: 'Trust bytes. Verify everything.',
    text: 'SHA-256 checks every replica before it is served. Read repair and background scrubbing replace damage using a verified healthy copy.',
    detail: 'Integrity on every read',
  },
  {
    icon: Radio,
    num: '04',
    title: 'Recovery comes built in.',
    text: 'Durable hints wait out unavailable nodes. When they return, replicas are delivered and placement converges automatically.',
    detail: 'Hinted handoff + rebalancing',
  },
];
export default function Landing() {
  const [topology, setTopology] = useState<Topology | null>(null),
    [step, setStep] = useState(0),
    [copied, setCopied] = useState(false),
    [menu, setMenu] = useState(false);
  useEffect(() => {
    let live = true;
    const load = () =>
      api<Topology>('/public/topology')
        .then((t) => {
          if (live) setTopology(t);
        })
        .catch(() => {});
    load();
    const timer = setInterval(load, 10000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, []);
  const steps = [
    [
      'A name finds a home.',
      'The object identifier maps to a point on the hash ring. Walking clockwise selects distinct physical owners.',
    ],
    [
      'One object. Multiple futures.',
      'The control plane streams verified bytes to the selected owners and commits metadata only after the write quorum acknowledges.',
    ],
    [
      'Failure becomes a detour.',
      'Reads use verified replicas. Missing owners receive durable hints, and the repair engine restores placement when they return.',
    ],
  ];
  return (
    <div className="landing">
      <header className="landing-nav">
        <Logo />
        <nav className={menu ? 'open' : ''}>
          <a href="#architecture" onClick={() => setMenu(false)}>
            Architecture
          </a>
          <a href="#capabilities" onClick={() => setMenu(false)}>
            Capabilities
          </a>
          <a href="#resilience" onClick={() => setMenu(false)}>
            Resilience
          </a>
          <Link to="/docs">Documentation</Link>
        </nav>
        <div>
          <a
            className="source-link"
            href="https://github.com/sarthak-singh18/storix"
            aria-label="Find Storix on GitHub"
            target="_blank"
            rel="noreferrer"
          >
            <GitBranch size={18} />
          </a>
          <Link to="/app" className="button primary small">
            Open console
            <ArrowUpRight size={15} />
          </Link>
          <button
            className="icon-button mobile-menu"
            onClick={() => setMenu(!menu)}
            aria-label="Toggle navigation"
          >
            {menu ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </header>
      <main>
        <section className="hero">
          <div className="hero-grid" />
          <div className="hero-topline">
            <span className="eyebrow">
              <span className="status-dot" /> DISTRIBUTED OBJECT STORAGE
            </span>
            <span className="mono hero-version">JAVA ENGINE / V1.0</span>
          </div>
          <div className="hero-body">
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7 }}
              className="hero-copy"
            >
              <h1>
                Store Anything.
                <br />
                <span>
                  Survive <em>Everything.</em>
                </span>
              </h1>
              <p>
                Nodes fail. Networks split. Bytes change.
                <br />
                Your data shouldn’t have to.
              </p>
              <div className="hero-actions">
                <Link className="button sage" to="/app">
                  Explore dashboard
                  <ArrowUpRight size={17} />
                </Link>
                <a className="button hero-secondary" href="#architecture">
                  View architecture
                  <ArrowRight size={16} />
                </a>
              </div>
              <div className="hero-footnote">
                <ShieldCheck size={15} />
                <span>Replicated. Verified. Automatically repaired.</span>
              </div>
            </motion.div>
            <motion.div
              className="hero-visual"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 1 }}
            >
              <div className="visual-title">
                <span className="mono">THE LIVING CLUSTER</span>
                <span className="live-label">
                  <i />
                  {topology ? 'LIVE TOPOLOGY' : 'CONNECTING'}
                </span>
              </div>
              <ClusterMap nodes={topology?.nodes || []} small />
              <div className="visual-foot">
                <span>
                  <i className="status-dot" />
                  {topology
                    ? `${topology.nodes.filter((n) => ['HEALTHY', 'RECOVERING'].includes(n.state)).length} nodes online`
                    : 'Waiting for backend'}
                </span>
                <span className="mono">
                  {topology
                    ? `N ${topology.policy.n} / W ${topology.policy.w} / R ${topology.policy.r}`
                    : '— / — / —'}
                </span>
              </div>
            </motion.div>
          </div>
          <div className="hero-bottom">
            <span>ENGINEERED FOR THE UNEXPECTED</span>
            <a href="#architecture">
              A closer look
              <ArrowDown size={14} />
            </a>
            <span className="mono">01 — 04</span>
          </div>
        </section>
        <section className="proof-strip">
          <div>
            <b>{topology?.nodes.length ?? '—'}</b>
            <span>independent storage nodes</span>
          </div>
          <div>
            <b>{topology ? `${topology.policy.n}×` : '—'}</b>
            <span>target replica durability</span>
          </div>
          <div>
            <b>SHA-256</b>
            <span>verified before every read</span>
          </div>
          <div>
            <b>{topology?.virtualNodes ?? '64'}</b>
            <span>virtual nodes per member</span>
          </div>
        </section>
        <section className="landing-section introduction" id="architecture">
          <div>
            <span className="eyebrow">01 / UNDER THE HOOD</span>
            <h2>
              Complex underneath.
              <br />
              <em>Clear on the surface.</em>
            </h2>
          </div>
          <p>
            Storage is easy until a machine disappears. Storix makes the difficult parts visible:
            where your objects live, how replicas agree, and what happens when something breaks.
          </p>
        </section>
        <section className="architecture-block">
          <div className="architecture-tabs">
            {steps.map((s, i) => (
              <button key={s[0]} className={step === i ? 'active' : ''} onClick={() => setStep(i)}>
                <span>0{i + 1}</span>
                {['Place the object', 'Replicate the bytes', 'Restore the balance'][i]}
                <ArrowUpRight size={16} />
              </button>
            ))}
          </div>
          <div className="architecture-content">
            <div>
              <span className="eyebrow">REQUEST LIFECYCLE / 0{step + 1}</span>
              <h3>{steps[step][0]}</h3>
              <p>{steps[step][1]}</p>
              <Link className="text-link" to="/app/replication">
                See the real workflow
                <ArrowUpRight size={16} />
              </Link>
            </div>
            <div className="lifecycle">
              <div className={step === 0 ? 'selected' : ''}>
                <Terminal size={23} />
                <b>Client</b>
                <small>upload / read</small>
              </div>
              <span className="lifecycle-arrow">→</span>
              <div className={step === 1 ? 'selected' : ''}>
                <Network size={23} />
                <b>Control plane</b>
                <small>hash / quorum / metadata</small>
              </div>
              <span className="lifecycle-arrow">→</span>
              <div className={step === 2 ? 'selected' : ''}>
                <HardDrive size={23} />
                <b>N storage nodes</b>
                <small>persist / verify / repair</small>
              </div>
            </div>
          </div>
        </section>
        <section className="landing-section" id="capabilities">
          <div className="section-title">
            <span className="eyebrow">02 / THE ENGINEERING</span>
            <h2>
              Less hoping.
              <br />
              <em>More guarantees.</em>
            </h2>
            <p>
              Real distributed systems primitives.
              <br />
              Built to be inspected, understood, and tested.
            </p>
          </div>
          <div className="capability-grid">
            {capabilities.map((c) => (
              <article key={c.num}>
                <div className="capability-top">
                  <c.icon size={25} strokeWidth={1.4} />
                  <span className="mono">{c.num}</span>
                </div>
                <h3>{c.title}</h3>
                <p>{c.text}</p>
                <span className="capability-detail">
                  <i />
                  {c.detail}
                </span>
              </article>
            ))}
          </div>
        </section>
        <section className="resilience-block" id="resilience">
          <div>
            <span className="eyebrow">03 / EMBRACE THE FAILURE</span>
            <h2>
              Go ahead.
              <br />
              <em>Pull a thread.</em>
            </h2>
            <p>
              Stop a node. Isolate its network. Change a byte on disk. Then watch the cluster find
              its way back.
            </p>
            <Link className="button sage" to="/app/laboratory">
              Enter the failure laboratory
              <ArrowUpRight size={17} />
            </Link>
            <small>Controlled faults. Real storage. Visible recovery.</small>
          </div>
          <div className="terminal-window">
            <div className="terminal-bar">
              <span>
                <i />
                <i />
                <i />
              </span>
              <span>storix / failure laboratory</span>
              <Activity size={14} />
            </div>
            <div className="terminal-body">
              <span className="terminal-comment">// A workflow to try on your local cluster</span>
              <p>
                <b>01</b> Upload an object<span>replicate</span>
              </p>
              <p>
                <b>02</b> Stop one owner<span>degrade</span>
              </p>
              <p>
                <b>03</b> Read from healthy replicas<span>verify</span>
              </p>
              <p>
                <b>04</b> Alter a replica, then scrub<span>repair</span>
              </p>
              <p>
                <b>05</b> Reconnect the missing node<span>recover</span>
              </p>
              <div>
                <span className="terminal-cursor" /> Every step has a real event trail.
              </div>
            </div>
          </div>
        </section>
        <section className="landing-section developer-section" id="developers">
          <div>
            <span className="eyebrow">04 / MAKE IT YOURS</span>
            <h2>
              Your cluster.
              <br />
              <em>One command away.</em>
            </h2>
            <p>
              Java 21. Spring Boot. React. PostgreSQL.
              <br />
              Four independent nodes and a control plane, ready to run.
            </p>
            <div className="developer-links">
              <Link className="text-link" to="/docs">
                Read the documentation
                <ArrowUpRight size={16} />
              </Link>
              <Link className="text-link" to="/app">
                Open the console
                <ArrowUpRight size={16} />
              </Link>
            </div>
          </div>
          <div className="command-box">
            <div>
              <span className="mono">QUICKSTART / DOCKER COMPOSE</span>
              <button
                className="icon-button"
                aria-label="Copy startup command"
                onClick={() => {
                  navigator.clipboard.writeText('docker compose up --build').then(() => {
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  });
                }}
              >
                {copied ? <Check size={16} /> : <Copy size={16} />}
              </button>
            </div>
            <code>
              <span>$</span> docker compose up --build
            </code>
            <p>
              Console <b>localhost:3000</b>
              <br />
              Control plane <b>localhost:8080</b>
            </p>
            <span className="command-foot">
              <span className="status-dot" /> Persistent volumes. Independent processes.
            </span>
          </div>
        </section>
        <section className="landing-cta">
          <span className="eyebrow">BUILT TO KEEP GOING</span>
          <h2>
            Give your data
            <br />a few more lives.
          </h2>
          <Link className="button primary" to="/app">
            Meet your cluster
            <ArrowUpRight size={18} />
          </Link>
        </section>
      </main>
      <footer className="landing-footer">
        <Logo />
        <span>Store Anything. Survive Everything.</span>
        <div>
          <Link to="/docs">Documentation</Link>
          <Link to="/app">
            Console
            <ArrowUpRight size={13} />
          </Link>
          <a href="https://github.com/sarthak-singh18/storix" target="_blank" rel="noreferrer">
            GitHub
            <ArrowUpRight size={13} />
          </a>
        </div>
        <small>© {new Date().getFullYear()} Storix. Built for resilience.</small>
      </footer>
    </div>
  );
}
