import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Expand, LocateFixed, Minus, Plus } from "lucide-react";
import { layoutFamilyTree } from "./familyTreeLayout";
import { useFamilyData } from "./useFamilyData";
import { colorForPerson, colorsForBranches, graphTheme } from "./graphTheme";
import { buildFamilyDataChecks } from "./familyDataChecks";
import { getFamilyLineAssignments } from "./familyBranches";

const nameFor = (person, lang) => lang === "ta" && person.tamil ? person.tamil : [person.name, person.secondName].filter(Boolean).join(" ");

export default function FamilyCanvasView({ people, selectedId, onSelect, lang, onLangChange, query, onQueryChange, matchingIds, view, onViewChange, isAdmin, status, onStatusChange, theme = "light" }) {
  const rootRef = useRef(null);
  const stageRef = useRef(null);
  const canvasRef = useRef(null);
  const nodesRef = useRef([]);
  const cameraRef = useRef({ tree: { x: 0, y: 0, k: 1 }, graph: { x: 0, y: 0, k: 1 } });
  const pointerRef = useRef(new Map());
  const gestureRef = useRef(null);
  const drawStateRef = useRef({});
  const [dimensions, setDimensions] = useState({ width: 900, height: 500 });
  const [hoveredId, setHoveredId] = useState("");
  const [colorMode, setColorMode] = useState("branch");
  const [fullView, setFullView] = useState(false);
  const [showDataChecks, setShowDataChecks] = useState(false);
  const [zoom, setZoom] = useState(1);
  const palette = useMemo(() => theme === "dark"
    ? { background: "#0d0f14", text: "#e7eaf0", muted: "#8a93a6", edge: "#465168", label: "rgba(13,15,20,.92)" }
    : { background: "#f7f9f8", text: "#202636", muted: "#778092", edge: "#465168", label: "rgba(255,255,255,.94)" }, [theme]);
  const family = useFamilyData(people, null);
  const familyLines = useMemo(() => getFamilyLineAssignments(people), [people]);
  const layoutPeople = useMemo(() => people.map(person => ({ ...person, branch: familyLines.get(person.id)?.branch || "Origin not recorded" })), [people, familyLines]);
  const layout = useMemo(() => layoutFamilyTree(layoutPeople), [layoutPeople]);
  const personMap = useMemo(() => new Map(people.map(person => [person.id, person])), [people]);
  const branches = useMemo(() => [...new Set([...familyLines.values()].map(line => line.branch))].sort((a, b) => a.localeCompare(b)), [familyLines]);
  const branchColors = useMemo(() => colorsForBranches(branches), [branches]);
  const branchCounts = useMemo(() => {
    const counts = new Map();
    familyLines.forEach(line => counts.set(line.branch, (counts.get(line.branch) || 0) + 1));
    return counts;
  }, [familyLines]);
  const generations = layout.generations || [];
  const dataChecks = useMemo(() => buildFamilyDataChecks(people), [people]);

  const fit = useCallback((targetView = view) => {
    const canvas = canvasRef.current;
    if (!canvas || !nodesRef.current.length) return;
    const activeNodes = nodesRef.current;
    const getX = node => targetView === "tree" ? node.tx : node.gx;
    const getY = node => targetView === "tree" ? node.ty : node.gy;
    const xs = activeNodes.map(getX), ys = activeNodes.map(getY);
    const padX = 100, padY = 90;
    const minX = Math.min(...xs) - padX, maxX = Math.max(...xs) + padX;
    const minY = Math.min(...ys) - padY, maxY = Math.max(...ys) + padY;
    const k = Math.max(.12, Math.min(1.35, (dimensions.width - 24) / (maxX - minX), (dimensions.height - 24) / (maxY - minY)));
    cameraRef.current[targetView] = { k, x: dimensions.width / 2 - (minX + maxX) / 2 * k, y: dimensions.height / 2 - (minY + maxY) / 2 * k };
    setZoom(k);
  }, [dimensions, view]);

  useEffect(() => {
    nodesRef.current = layout.nodes.map(person => ({
      ...person,
      resolvedBranch: familyLines.get(person.id)?.branch || "Family",
      secondaryBranches: familyLines.get(person.id)?.secondaryBranches || [],
      tx: person.x,
      ty: person.y,
      gx: person.x * .52 + (Math.random() - .5) * 24,
      gy: person.y * .52 + (Math.random() - .5) * 24,
      vx: 0,
      vy: 0,
      radius: 8 + Math.min(6, Math.sqrt(family.neighbors.get(person.id)?.length || 0) * 1.7),
      neighbors: family.neighbors.get(person.id) || [],
    }));
    cameraRef.current = { tree: { x: 0, y: 0, k: 1 }, graph: { x: 0, y: 0, k: 1 } };
    requestAnimationFrame(() => fit(view));
  }, [layout, family, familyLines, fit, view]);

  useEffect(() => {
    if (!stageRef.current) return undefined;
    const observer = new ResizeObserver(([entry]) => setDimensions({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(stageRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => { fit(view); }, [dimensions, view, fit]);

  useEffect(() => {
    const node = personMap.get(selectedId);
    const text = (query || "").trim().toLocaleLowerCase();
    if (!text) return;
    const found = people.find(person => matchingIds.has(person.id) && [person.name, person.secondName, person.tamil].some(value => (value || "").toLocaleLowerCase().includes(text)));
    if (!found || found.id === node?.id) return;
    onSelect(found.id);
    const target = nodesRef.current.find(item => item.id === found.id);
    if (target && view === "graph") {
      const camera = cameraRef.current.graph;
      camera.x = dimensions.width / 2 - target.gx * camera.k;
      camera.y = dimensions.height / 2 - target.gy * camera.k;
    }
  }, [query, people, matchingIds, personMap, selectedId, onSelect, view, dimensions]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const handleFullscreen = () => setFullView(Boolean(document.fullscreenElement) || root.classList.contains("fullscreen-fallback"));
    document.addEventListener("fullscreenchange", handleFullscreen);
    return () => document.removeEventListener("fullscreenchange", handleFullscreen);
  }, []);

  useEffect(() => {
    drawStateRef.current = { people, family, matchingIds, selectedId, hoveredId, colorMode, lang, view, layout, personMap, dimensions, palette };
  }, [people, family, matchingIds, selectedId, hoveredId, colorMode, lang, view, layout, personMap, dimensions, palette]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext("2d");
    let raf = 0;
    let frame = 0;
    const draw = time => {
      raf = requestAnimationFrame(draw);
      frame += 1;
      const state = drawStateRef.current;
      const { people: currentPeople = [], family: currentFamily, matchingIds: matches, selectedId: selected, hoveredId: hovered, colorMode: mode, lang: language, view: currentView, dimensions: dims, palette: colors = graphTheme } = state;
      if (!ctx || !currentFamily) return;
      const dpr = window.devicePixelRatio || 1;
      if (canvas.width !== Math.round(dims.width * dpr) || canvas.height !== Math.round(dims.height * dpr)) {
        canvas.width = Math.round(dims.width * dpr); canvas.height = Math.round(dims.height * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, dims.width, dims.height);

      const nodes = nodesRef.current;
      const byId = new Map(nodes.map(node => [node.id, node]));
      const camera = cameraRef.current[currentView];
      let alpha = state.alpha || .75;
      if (currentView === "graph" && alpha > .025) {
        for (let i = 0; i < nodes.length; i += 1) for (let j = i + 1; j < nodes.length; j += 1) {
          const a = nodes[i], b = nodes[j];
          const dx = a.gx - b.gx, dy = a.gy - b.gy, d2 = dx * dx + dy * dy + .01, d = Math.sqrt(d2), f = 2200 / d2 * alpha;
          a.vx += dx / d * f; a.vy += dy / d * f; b.vx -= dx / d * f; b.vy -= dy / d * f;
        }
        currentFamily.links.forEach(link => {
          const source = byId.get(link.source), target = byId.get(link.target);
          if (!source || !target) return;
          const dx = target.gx - source.gx, dy = target.gy - source.gy, distance = Math.hypot(dx, dy) || 1;
          const length = link.type === "spouse" ? 58 : 100, force = (distance - length) * .045 * alpha;
          source.vx += dx / distance * force; source.vy += dy / distance * force;
          target.vx -= dx / distance * force; target.vy -= dy / distance * force;
        });
        nodes.forEach(node => {
          if (gestureRef.current?.drag?.id === node.id) return;
          node.vx -= node.gx * .003 * alpha; node.vy -= node.gy * .003 * alpha;
          node.vx *= .82; node.vy *= .82; node.gx += node.vx; node.gy += node.vy;
        });
        alpha = Math.max(alpha * .992, .02); drawStateRef.current.alpha = alpha;
        if (frame % 45 === 0 && frame < 270) fit("graph");
      }

      ctx.translate(camera.x, camera.y); ctx.scale(camera.k, camera.k);
      const focus = byId.get(hovered) || byId.get(selected);
      const focusNeighbors = new Set([focus?.id, ...(focus?.neighbors || [])].filter(Boolean));
      const isLit = id => !focus || focusNeighbors.has(id);
      const getPos = node => currentView === "tree" ? { x: node.tx, y: node.ty } : { x: node.gx, y: node.gy };

      if (currentView === "tree") {
        ctx.font = `${11 / camera.k}px system-ui, sans-serif`; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
        generationsFor(currentPeople).forEach((generation, index) => {
          const y = index * 205;
          ctx.save(); ctx.globalAlpha = .8; ctx.strokeStyle = colors.edge; ctx.lineWidth = 1 / camera.k; ctx.setLineDash([3 / camera.k, 7 / camera.k]);
          ctx.beginPath(); ctx.moveTo(0, y + 42); ctx.lineTo(layout.width, y + 42); ctx.stroke(); ctx.setLineDash([]);
          ctx.fillStyle = colors.muted; ctx.fillText(`GEN ${generation}`, 10, y + 18); ctx.restore();
        });
        currentFamily.links.filter(link => link.type === "spouse").forEach(link => {
          const a = byId.get(link.source), b = byId.get(link.target); if (!a || !b || a.generation !== b.generation) return;
          const pa = getPos(a), pb = getPos(b), dir = pa.x < pb.x ? 1 : -1;
          ctx.save(); ctx.globalAlpha = isLit(a.id) && isLit(b.id) ? 1 : .14; ctx.strokeStyle = "#f5b14a"; ctx.lineWidth = 1.4 / camera.k; ctx.setLineDash([5 / camera.k, 5 / camera.k]);
          ctx.beginPath(); ctx.moveTo(pa.x + dir * 12, pa.y); ctx.lineTo(pb.x - dir * 12, pb.y); ctx.stroke(); ctx.setLineDash([]);
          ctx.beginPath(); ctx.arc((pa.x + pb.x) / 2, (pa.y + pb.y) / 2, 2.5 / camera.k, 0, Math.PI * 2); ctx.fillStyle = "#f5b14a"; ctx.fill(); ctx.restore();
        });
        currentPeople.forEach(child => {
          const target = byId.get(child.id), parents = (child.parentIds || []).map(id => byId.get(id)).filter(Boolean);
          if (!target || !parents.length) return;
          const positions = parents.map(getPos), to = getPos(target), startX = positions.reduce((sum, p) => sum + p.x, 0) / positions.length;
          const startY = Math.max(...positions.map(p => p.y)) + 16, endY = to.y - 15;
          ctx.save(); ctx.globalAlpha = focus && !(focus.id === child.id || parents.some(parent => focusNeighbors.has(parent.id))) ? .14 : 1;
          ctx.strokeStyle = "#465168"; ctx.lineWidth = 1.35 / camera.k;
          if (parents.length > 1 && child.generation > Math.max(...parents.map(parent => parent.generation)) + 1) ctx.setLineDash([3 / camera.k, 5 / camera.k]);
          ctx.beginPath(); ctx.moveTo(startX, startY); const mid = startY + (endY - startY) * .52; ctx.bezierCurveTo(startX, mid, to.x, mid, to.x, endY); ctx.stroke(); ctx.restore();
        });
      } else {
        currentFamily.links.forEach(link => {
          const a = byId.get(link.source), b = byId.get(link.target); if (!a || !b) return;
          const pa = getPos(a), pb = getPos(b);
          ctx.save(); ctx.globalAlpha = isLit(a.id) && isLit(b.id) ? 1 : .14; ctx.strokeStyle = colors.edge; ctx.lineWidth = focus && isLit(a.id) && isLit(b.id) ? 1.9 / camera.k : 1.2 / camera.k;
          if (link.type === "spouse") ctx.setLineDash([5 / camera.k, 5 / camera.k]);
          ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke(); ctx.restore();
        });
      }

      const labels = [];
      nodes.forEach(node => {
        const position = getPos(node), chosen = node.id === (hovered || selected);
        const neighbor = Boolean(focus && focusNeighbors.has(node.id));
        const visible = camera.k >= .22 || chosen || neighbor;
        if (!visible) return;
        const label = nameFor(node, language);
        ctx.font = `${chosen ? 650 : 500} ${12 / camera.k}px system-ui, 'Noto Sans Tamil', sans-serif`;
        const width = Math.min(ctx.measureText(label).width * camera.k, 185) + 10;
        const height = node.birthYear && currentView === "tree" ? 32 : 20;
        const rect = {
          left: camera.x + position.x * camera.k - width / 2,
          right: camera.x + position.x * camera.k + width / 2,
          top: camera.y + (position.y + node.radius + 14 / camera.k) * camera.k,
          bottom: camera.y + (position.y + node.radius + 14 / camera.k) * camera.k + height,
          priority: chosen ? 3 : neighbor ? 2 : 1,
          node,
        };
        labels.push(rect);
      });
      const acceptedLabels = [];
      const labelVisibility = new Set();
      labels.sort((a, b) => b.priority - a.priority || a.top - b.top || a.left - b.left).forEach(label => {
        const overlaps = acceptedLabels.some(other => label.left < other.right + 5 && label.right + 5 > other.left && label.top < other.bottom + 3 && label.bottom + 3 > other.top);
        if (!overlaps) { acceptedLabels.push(label); labelVisibility.add(label.node.id); }
      });

      nodes.forEach(node => {
        const position = getPos(node), person = node, selectedNow = person.id === (hovered || selected);
        const matchesNow = !matches || matches.has(person.id);
        const on = (!focus || focusNeighbors.has(person.id)) && matchesNow;
        const color = mode === "branch" ? branchColors.get(person.resolvedBranch) || colorForPerson(person, mode) : colorForPerson(person, mode), radius = node.radius;
        ctx.save(); ctx.globalAlpha = on ? 1 : focus && !focusNeighbors.has(person.id) ? .16 : .24;
        if (mode === "branch") person.secondaryBranches.forEach((branch, index) => {
          ctx.beginPath(); ctx.arc(position.x, position.y, radius + (4 + index * 4) / camera.k, 0, Math.PI * 2);
          ctx.lineWidth = 1.7 / camera.k; ctx.strokeStyle = branchColors.get(branch) || colorForPerson({ branch }, "branch"); ctx.stroke();
        });
        ctx.beginPath(); ctx.arc(position.x, position.y, radius * (selectedNow ? 1 + .06 * Math.sin(time / 280) : 1), 0, Math.PI * 2);
        ctx.shadowColor = color; ctx.shadowBlur = on ? (selectedNow ? 26 : 13) : 0;
        ctx.fillStyle = person.status === "Living" ? color : colors.background; ctx.fill(); ctx.shadowBlur = 0;
        ctx.lineWidth = (selectedNow ? 2.6 : 2) / camera.k; ctx.strokeStyle = color; ctx.stroke();
        const showLabel = labelVisibility.has(person.id);
        if (showLabel) {
          const label = nameFor(person, language), screenFont = person.birthYear ? 12 : 12;
          const font = screenFont / camera.k;
          ctx.font = `${selectedNow ? 650 : 500} ${font}px system-ui, 'Noto Sans Tamil', sans-serif`;
          ctx.textAlign = "center"; ctx.textBaseline = "top";
          const y = position.y + radius + (16 + (mode === "branch" ? 3 : 0)) / camera.k;
          const width = Math.min(ctx.measureText(label).width, 185 / camera.k);
          ctx.fillStyle = colors.label; ctx.fillRect(position.x - width / 2 - 4 / camera.k, y - 2 / camera.k, width + 8 / camera.k, (person.birthYear && currentView === "tree" ? 30 : 18) / camera.k);
          ctx.fillStyle = on ? colors.text : colors.muted; ctx.fillText(label, position.x, y, 185 / camera.k);
          if (person.birthYear && currentView === "tree" && camera.k > .4) { ctx.font = `${10 / camera.k}px system-ui,sans-serif`; ctx.fillStyle = on ? colors.muted : "#9299a5"; ctx.fillText(String(person.birthYear), position.x, y + 15 / camera.k); }
        }
        ctx.restore();
      });
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [layout, view, fit, branchColors]);

  const pointFor = event => {
    const rect = canvasRef.current.getBoundingClientRect(), camera = cameraRef.current[view];
    return { x: (event.clientX - rect.left - camera.x) / camera.k, y: (event.clientY - rect.top - camera.y) / camera.k };
  };
  const findHit = event => {
    const point = pointFor(event);
    return [...nodesRef.current].reverse().find(node => { const x = view === "tree" ? node.tx : node.gx, y = view === "tree" ? node.ty : node.gy; return (x - point.x) ** 2 + (y - point.y) ** 2 < (node.radius + 9 / cameraRef.current[view].k) ** 2; });
  };
  const onPointerDown = event => {
    const canvas = canvasRef.current; canvas.setPointerCapture(event.pointerId);
    pointerRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const hit = findHit(event), camera = cameraRef.current[view];
    if (pointerRef.current.size > 1) {
      const pair = [...pointerRef.current.values()];
      gestureRef.current = { type: "pinch", distance: Math.hypot(pair[0].x - pair[1].x, pair[0].y - pair[1].y), scale: camera.k };
    } else if (hit && view === "graph") gestureRef.current = { type: "node", id: hit.id, moved: 0 };
    else gestureRef.current = { type: "pan", x: event.clientX - camera.x, y: event.clientY - camera.y, moved: 0, hit: hit?.id || "" };
  };
  const onPointerMove = event => {
    const camera = cameraRef.current[view];
    if (pointerRef.current.has(event.pointerId)) pointerRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const gesture = gestureRef.current;
    if (!gesture) {
      const hit = findHit(event); setHoveredId(hit?.id || ""); canvasRef.current.style.cursor = hit ? "pointer" : "grab"; return;
    }
    if (gesture.type === "node") {
      const node = nodesRef.current.find(item => item.id === gesture.id), point = pointFor(event);
      if (node) { node.gx = point.x; node.gy = point.y; node.vx = node.vy = 0; gesture.moved += 1; }
    } else if (gesture.type === "pan") {
      gesture.moved += 1; camera.x = event.clientX - gesture.x; camera.y = event.clientY - gesture.y;
    } else if (gesture.type === "pinch" && pointerRef.current.size > 1) {
      const pair = [...pointerRef.current.values()], distance = Math.hypot(pair[0].x - pair[1].x, pair[0].y - pair[1].y);
      camera.k = Math.max(.12, Math.min(3, gesture.scale * distance / Math.max(1, gesture.distance))); setZoom(camera.k);
    }
  };
  const onPointerUp = event => {
    const gesture = gestureRef.current;
    if (gesture?.type === "node" && gesture.moved < 3) onSelect(gesture.id);
    else if (gesture?.type === "pan" && gesture.moved < 3) onSelect(gesture.hit);
    pointerRef.current.delete(event.pointerId); gestureRef.current = null;
  };
  const onWheel = event => {
    event.preventDefault(); const camera = cameraRef.current[view], rect = canvasRef.current.getBoundingClientRect();
    const x = event.clientX - rect.left, y = event.clientY - rect.top, next = Math.max(.12, Math.min(3, camera.k * (event.deltaY < 0 ? 1.12 : .89))), ratio = next / camera.k;
    camera.x = x - (x - camera.x) * ratio; camera.y = y - (y - camera.y) * ratio; camera.k = next; setZoom(next);
  };
  const zoomBy = amount => { const camera = cameraRef.current[view], next = Math.max(.12, Math.min(3, camera.k * amount)), ratio = next / camera.k; camera.x = dimensions.width / 2 - (dimensions.width / 2 - camera.x) * ratio; camera.y = dimensions.height / 2 - (dimensions.height / 2 - camera.y) * ratio; camera.k = next; setZoom(next); };
  const toggleFullView = async () => {
    const root = rootRef.current;
    if (!fullView) {
      if (typeof root.requestFullscreen !== "function") { root.classList.add("fullscreen-fallback"); setFullView(true); return; }
      try { await root.requestFullscreen(); }
      catch { root.classList.add("fullscreen-fallback"); setFullView(true); }
    } else if (document.fullscreenElement) await document.exitFullscreen();
    else { root.classList.remove("fullscreen-fallback"); setFullView(false); }
  };
  const selected = personMap.get(selectedId);
  const generationValues = generations.length ? generations : [...new Set(people.map(person => person.generation))].sort((a, b) => a - b);
  const focusDataCheck = check => {
    const node = nodesRef.current.find(item => item.id === check.personId);
    if (node) {
      const x = view === "tree" ? node.tx : node.gx;
      const y = view === "tree" ? node.ty : node.gy;
      const camera = cameraRef.current[view];
      camera.x = dimensions.width / 2 - x * camera.k;
      camera.y = dimensions.height / 2 - y * camera.k;
    }
    onSelect(check.personId);
  };

  return <section ref={rootRef} className={`family-reference-canvas ${fullView ? "is-full-view" : ""}`}>
    <div className="reference-toolbar">
      <div className="reference-brand">ROOTS<small>FAMILY · {people.length} PEOPLE</small></div>
      <div className="reference-tabs"><button type="button" className={view === "tree" ? "on" : ""} onClick={() => onViewChange("tree")}>Tree</button>{isAdmin && <button type="button" className={view === "graph" ? "on" : ""} onClick={() => onViewChange("graph")}>Graph</button>}</div>
      <button type="button" onClick={onLangChange} aria-label="Switch language">தமிழ் / EN</button>
      <button type="button" className={colorMode === "generation" ? "on" : ""} onClick={() => setColorMode(current => current === "branch" ? "generation" : "branch")}>Colour: {colorMode === "branch" ? "Branch" : "Generation"}</button>
      <button type="button" className={status !== "All" ? "on" : ""} onClick={onStatusChange}>Show: {status}</button>
      <input value={query} onChange={event => onQueryChange(event.target.value)} placeholder="Search name…" aria-label="Search name"/>
      <button type="button" onClick={() => fit()}>Reset view</button>
      <button type="button" className={showDataChecks ? "on" : ""} onClick={() => setShowDataChecks(open => !open)} aria-expanded={showDataChecks} aria-controls="family-data-checks">Data checks ({dataChecks.length})</button>
      <button type="button" className="reference-zoom" onClick={() => zoomBy(1.2)} aria-label="Zoom in"><Plus size={15}/></button>
      <button type="button" className="reference-zoom" onClick={() => zoomBy(.83)} aria-label="Zoom out"><Minus size={15}/></button>
      <button type="button" onClick={toggleFullView} aria-label={fullView ? "Exit full view" : "Enable full view"}><Expand size={14}/>{fullView ? "Exit full view" : "Full view"}</button>
    </div>
    <div className="reference-canvas-stage" ref={stageRef}>
      <canvas ref={canvasRef} aria-label="Interactive family tree and graph" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onWheel={onWheel}/>
      {selected && !showDataChecks && <aside className="reference-info"><button className="reference-info-close" onClick={() => onSelect("")} aria-label="Close member details">×</button><h3>{[selected.name, selected.secondName].filter(Boolean).join(" ")}</h3><div className="reference-tamil">{selected.tamil}</div><dl><dt>Born</dt><dd>{selected.birthYear || "Year unknown"}</dd><dt>Status</dt><dd>{selected.status}</dd><dt>Generation</dt><dd>{selected.generation}</dd><dt>Family line</dt><dd>{familyLines.get(selected.id)?.branch || selected.branch || "Origin not recorded"}</dd>{familyLines.get(selected.id)?.secondaryBranches?.length > 0 && <><dt>Other parent lines</dt><dd>{familyLines.get(selected.id).secondaryBranches.join(", ")}</dd></>}{selected.place && <><dt>Place</dt><dd>{selected.place}</dd></>}</dl><div className="reference-relatives">Parents: {(selected.parentIds || []).map(id => nameFor(personMap.get(id), lang)).filter(Boolean).join(", ") || "—"}<br/>Spouse: {(selected.spouseIds || []).map(id => nameFor(personMap.get(id), lang)).filter(Boolean).join(", ") || "—"}<br/>Children: {(selected.children || []).map(id => nameFor(personMap.get(id), lang)).filter(Boolean).join(", ") || "—"}</div></aside>}
      {showDataChecks && <aside className="reference-checks" id="family-data-checks" aria-label={lang === "ta" ? "தரவு சரிபார்ப்புகள்" : "Data checks"}>
        <div className="reference-checks-heading"><div><h3>{lang === "ta" ? "தரவு சரிபார்ப்புகள்" : "Data checks"}</h3><span>{lang === "ta" ? `${dataChecks.length} பரிந்துரைகள்` : `${dataChecks.length} suggestions`}</span></div><button className="reference-info-close" onClick={() => setShowDataChecks(false)} aria-label={lang === "ta" ? "மூடு" : "Close data checks"}>×</button></div>
        {dataChecks.length ? <ul className="reference-check-list">{dataChecks.map(check => <li key={check.id}><button type="button" className={`reference-check-item ${check.severity}`} onClick={() => focusDataCheck(check)}><span className="reference-check-dot" aria-hidden="true"/><span>{lang === "ta" ? check.tamilMessage : check.message}</span></button></li>)}</ul> : <p className="reference-checks-empty">{lang === "ta" ? "சரிபார்க்க வேண்டிய பிரச்சினைகள் இல்லை." : "No issues found in the current family records."}</p>}
      </aside>}
      <div className="reference-legend"><strong>{colorMode === "branch" ? (lang === "ta" ? "குடும்ப வரிசை (தந்தை பதிவு இருந்தால்)" : "Family line (father when recorded)") : (lang === "ta" ? "தலைமுறை" : "Generation")}</strong>{(colorMode === "branch" ? branches : generationValues.map(String)).map(item => <span key={item}><i style={{ background: colorMode === "branch" ? branchColors.get(item) : colorForPerson({ generation: Number(item) }, colorMode) }}/>{colorMode === "branch" ? `${item} (${branchCounts.get(item) || 0})` : `${lang === "ta" ? "தலைமுறை" : "Generation"} ${item}`}</span>)}{colorMode === "branch" && <span><i className="reference-secondary-ring"/>{lang === "ta" ? "பதிவான மற்றொரு பெற்றோரின் வரிசை" : "Other recorded parent line"}</span>}<span><i className="reference-hollow"/>{lang === "ta" ? "மறைந்தவர்" : "Deceased"}</span><span><u/>{lang === "ta" ? "துணைவர்" : "Spouse"}</span></div>
      <div className="reference-zoom-level"><LocateFixed size={12}/> {Math.round(zoom * 100)}%</div>
    </div>
  </section>;
}

function generationsFor(people) { return [...new Set(people.map(person => person.generation))].sort((a, b) => a - b); }
