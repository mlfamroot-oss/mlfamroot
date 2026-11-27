import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LocateFixed } from "lucide-react";
import { layoutFamilyTree } from "./familyTreeLayout";
import { useFamilyData } from "./useFamilyData";
import { colorForPerson, graphTheme } from "./graphTheme";

const displayName = (person, lang) => lang === "ta" && person.tamil ? person.tamil : [person.name, person.secondName].filter(Boolean).join(" ");

export default function FamilyTreeView({ people, selectedId, onSelect, lang = "en", matchingIds }) {
  const viewportRef = useRef(null);
  const pointers = useRef(new Map());
  const gesture = useRef(null);
  const [viewport, setViewport] = useState({ width: 760, height: 500 });
  const [transform, setTransform] = useState({ x: 0, y: 0, scale: 1 });
  const [hoveredId, setHoveredId] = useState(null);
  const [colorMode, setColorMode] = useState("branch");
  const layout = useMemo(() => layoutFamilyTree(people), [people]);
  const family = useFamilyData(people, matchingIds);
  const matches = matchingIds ? new Set(matchingIds) : null;
  const connected = new Set([hoveredId || selectedId, ...(family.neighbors.get(hoveredId || selectedId) || [])].filter(Boolean));

  const fitToScreen = useCallback((width = viewport.width, height = viewport.height) => {
    if (!layout.width || !layout.height) return;
    const scale = Math.min(1, (width - 42) / layout.width, (height - 42) / layout.height);
    setTransform({
      scale: Math.max(.08, scale),
      x: (width - layout.width * Math.max(.08, scale)) / 2,
      y: (height - layout.height * Math.max(.08, scale)) / 2,
    });
  }, [layout, viewport.width, viewport.height]);

  useEffect(() => {
    if (!viewportRef.current) return undefined;
    const observer = new ResizeObserver(([entry]) => setViewport({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(viewportRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => { fitToScreen(); }, [fitToScreen]);

  const handlePointerDown = event => {
    if (event.target.closest("button")) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const points = [...pointers.current.values()];
    if (points.length >= 2) {
      const distance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
      gesture.current = { pinch: true, distance, scale: transform.scale, midpoint: { x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2 } };
    } else gesture.current = { pinch: false, x: event.clientX, y: event.clientY, panX: transform.x, panY: transform.y };
  };
  const handlePointerMove = event => {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const points = [...pointers.current.values()];
    if (points.length >= 2 && gesture.current?.pinch) {
      const distance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
      const nextScale = Math.max(.08, Math.min(2.6, gesture.current.scale * distance / Math.max(1, gesture.current.distance)));
      setTransform(current => ({ ...current, scale: nextScale }));
    } else if (gesture.current && !gesture.current.pinch) {
      setTransform(current => ({ ...current, x: gesture.current.panX + event.clientX - gesture.current.x, y: gesture.current.panY + event.clientY - gesture.current.y }));
    }
  };
  const handlePointerUp = event => {
    pointers.current.delete(event.pointerId);
    gesture.current = null;
  };
  const handleWheel = event => {
    event.preventDefault();
    const rect = viewportRef.current.getBoundingClientRect();
    const px = event.clientX - rect.left, py = event.clientY - rect.top;
    setTransform(current => {
      const scale = Math.max(.08, Math.min(2.6, current.scale * (event.deltaY < 0 ? 1.12 : .89)));
      const ratio = scale / current.scale;
      return { scale, x: px - (px - current.x) * ratio, y: py - (py - current.y) * ratio };
    });
  };

  const nodesById = new Map(layout.nodes.map(node => [node.id, node]));
  const rootY = generation => {
    const rowIndex = layout.generations.indexOf(generation);
    return rowIndex * 205;
  };

  return <section className="obsidian-view obsidian-tree-view" aria-label={lang === "ta" ? "குடும்ப மரம்" : "Vertical family tree"}>
    <div className="obsidian-toolbar">
      <div className="obsidian-mode-toggle" role="group" aria-label="Node colours"><button type="button" className={colorMode === "branch" ? "active" : ""} onClick={() => setColorMode("branch")}>Branch</button><button type="button" className={colorMode === "generation" ? "active" : ""} onClick={() => setColorMode("generation")}>Generation</button></div>
      <button type="button" className="obsidian-reset" onClick={() => fitToScreen()} aria-label={lang === "ta" ? "காட்சியை மீட்டமை" : "Reset view"}><LocateFixed size={14}/> Reset view</button>
    </div>
    <div className="obsidian-tree-viewport" ref={viewportRef} onPointerDown={handlePointerDown} onPointerMove={handlePointerMove} onPointerUp={handlePointerUp} onPointerCancel={handlePointerUp} onWheel={handleWheel} onClick={event => { if (!event.target.closest(".obsidian-tree-node")) onSelect(""); }}>
      <div className="obsidian-tree-world" style={{ width: layout.width, height: layout.height, transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})` }}>
        <svg className="obsidian-tree-lines" width={layout.width} height={layout.height} aria-hidden="true">
          {layout.generations.map(generation => <g key={`row-${generation}`}><line x1="0" y1={rootY(generation) + 38} x2={layout.width} y2={rootY(generation) + 38} className="obsidian-generation-guide"/><text x="8" y={rootY(generation) + 18} className="obsidian-generation-label">GEN {generation}</text></g>)}
          {layout.edges.map(edge => {
            if (edge.type === "spouse") {
              const a = nodesById.get(edge.from), b = nodesById.get(edge.to);
              if (!a || !b) return null;
              const color = colorForPerson(a, colorMode);
              const direction = a.x <= b.x ? 1 : -1;
              const x1 = a.x + direction * 84, x2 = b.x - direction * 84;
              return <g key={edge.id} opacity={hoveredId && !connected.has(a.id) ? .18 : 1}><line x1={x1} y1={a.y} x2={x2} y2={b.y} className="obsidian-spouse-edge" stroke={color}/><circle cx={(x1 + x2) / 2} cy={(a.y + b.y) / 2} r="2.5" fill={color}/></g>;
            }
            const parentIds = edge.parents || [edge.from];
            const related = parentIds.some(id => connected.has(id)) || connected.has(edge.to);
            const opacity = (hoveredId || selectedId) && !related ? .15 : 1;
            const midY = edge.sourceY + (edge.targetY - edge.sourceY) * .52;
            return <path key={edge.id} d={`M ${edge.sourceX} ${edge.sourceY} C ${edge.sourceX} ${midY}, ${edge.targetX} ${midY}, ${edge.targetX} ${edge.targetY}`} className="obsidian-parent-edge" opacity={opacity}/>;
          })}
        </svg>
        {layout.nodes.map(person => {
          const active = person.id === (hoveredId || selectedId);
          const related = connected.has(person.id);
          const color = colorForPerson(person, colorMode);
          const opacity = (hoveredId || selectedId) && !related ? .18 : (matches && !matches.has(person.id) ? .22 : 1);
          return <button key={person.id} type="button" className={`obsidian-tree-node ${person.id === selectedId ? "selected" : ""} ${person.status === "Deceased" ? "deceased" : ""}`} style={{ left: person.x, top: person.y, "--node-color": color, opacity }} onMouseEnter={() => setHoveredId(person.id)} onMouseLeave={() => setHoveredId(null)} onPointerDown={event => event.stopPropagation()} onClick={() => onSelect(person.id)} aria-label={`${displayName(person, lang)}, generation ${person.generation}`}>
            <span className="obsidian-tree-dot"/>{person.photoData && <img src={person.photoData} alt=""/>}<strong>{displayName(person, lang)}</strong><small>{person.birthYear || "—"}</small>
          </button>;
        })}
      </div>
      <div className="obsidian-tree-legend"><strong>{colorMode === "branch" ? "Branch colour" : "Generation colour"}</strong>{(colorMode === "branch" ? [...new Set(people.map(person => person.branch || "Family"))] : layout.generations).map((item, index) => <span key={item}><i style={{ background: colorMode === "branch" ? colorForPerson({ branch: item }, colorMode) : colorForPerson({ generation: item }, colorMode) }}/>{colorMode === "branch" ? item : `Generation ${item}`}</span>)}<span><i className="legend-hollow"/>Deceased</span><span><i className="legend-line"/>Parent / child</span><span><i className="legend-line spouse"/>Spouse</span></div>
    </div>
  </section>;
}
