import React, { useEffect, useMemo, useRef, useState } from "react";
import ForceGraph2D from "react-force-graph-2d";
import { LocateFixed } from "lucide-react";
import { useFamilyData } from "./useFamilyData";
import { colorForPerson, graphTheme } from "./graphTheme";

const labelFor = (person, lang) => lang === "ta" && person.tamil ? person.tamil : [person.name, person.secondName].filter(Boolean).join(" ");

export default function FamilyGraphView({ people, selectedId, onSelect, lang = "en", query = "", matchingIds }) {
  const graphRef = useRef(null);
  const stageRef = useRef(null);
  const [size, setSize] = useState({ width: 760, height: 520 });
  const [hoveredId, setHoveredId] = useState(null);
  const [colorMode, setColorMode] = useState("branch");
  const family = useFamilyData(people, matchingIds);
  const graphData = useMemo(() => {
    const generations = [...new Set(people.map(person => person.generation))].sort((a, b) => a - b);
    return {
      nodes: family.nodes.map((node, index) => ({
        ...node,
        x: ((generations.indexOf(node.person.generation) - (generations.length - 1) / 2) * 125) + (index % 3 - 1) * 24,
        y: (index % 7 - 3) * 24,
      })),
      links: family.links.map(link => ({ ...link })),
    };
  }, [family, people]);

  useEffect(() => {
    if (!stageRef.current) return undefined;
    const observer = new ResizeObserver(([entry]) => setSize({ width: Math.max(320, entry.contentRect.width), height: Math.max(360, entry.contentRect.height) }));
    observer.observe(stageRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const graph = graphRef.current;
    if (!graph) return;
    graph.d3Force("charge")?.strength(-145);
    graph.d3Force("link")?.distance(link => link.type === "spouse" ? 70 : 105).strength(.72);
    graph.d3Force("center")?.strength(.035);
  }, [graphData]);

  useEffect(() => {
    const graph = graphRef.current;
    if (hoveredId) graph?.resumeAnimation?.();
    else graph?.pauseAnimation?.();
    return () => graph?.pauseAnimation?.();
  }, [hoveredId]);

  useEffect(() => {
    const text = query.trim().toLocaleLowerCase();
    if (!text || !graphRef.current) return;
    const found = graphData.nodes.find(node => node.matches && [node.person.name, node.person.secondName, node.person.tamil].some(value => (value || "").toLocaleLowerCase().includes(text)));
    if (found) {
      onSelect(found.id);
      graphRef.current.centerAt(found.x || 0, found.y || 0, 500);
      graphRef.current.zoom(1.8, 500);
    }
  }, [query, graphData, onSelect]);

  const focusId = hoveredId || selectedId;
  const neighbors = new Set([focusId, ...(family.neighbors.get(focusId) || [])].filter(Boolean));
  const legendItems = colorMode === "branch"
    ? [...new Set(people.map(person => person.branch || "Family"))].map(branch => ({ label: branch, color: colorForPerson({ branch }, colorMode) }))
    : [...new Set(people.map(person => person.generation))].sort((a, b) => a - b).map(generation => ({ label: `Generation ${generation}`, color: colorForPerson({ generation }, colorMode) }));
  const resetView = () => { graphRef.current?.zoomToFit(500, 65); };

  return <section className="obsidian-view obsidian-graph-view" aria-label={lang === "ta" ? "குடும்ப வரைபடம்" : "Family graph view"}>
    <div className="obsidian-toolbar">
      <div className="obsidian-mode-toggle" role="group" aria-label="Node colours">
        <button type="button" className={colorMode === "branch" ? "active" : ""} onClick={() => setColorMode("branch")}>Branch</button>
        <button type="button" className={colorMode === "generation" ? "active" : ""} onClick={() => setColorMode("generation")}>Generation</button>
      </div>
      <button type="button" className="obsidian-reset" onClick={resetView} aria-label={lang === "ta" ? "காட்சியை மீட்டமை" : "Reset view"}><LocateFixed size={14}/> Reset view</button>
    </div>
    <div className="obsidian-graph-stage" ref={stageRef}>
      <ForceGraph2D
        ref={graphRef} graphData={graphData} width={size.width} height={size.height}
        backgroundColor={graphTheme.background} minZoom={.4} maxZoom={3}
        enableNodeDrag enablePanInteraction enableZoomInteraction
        d3AlphaDecay={.035} d3VelocityDecay={.38} cooldownTicks={170}
        onNodeClick={node => onSelect(node.id)} onBackgroundClick={() => onSelect("")}
        onNodeHover={node => setHoveredId(node?.id || null)}
        linkColor={link => {
          const source = typeof link.source === "object" ? link.source.id : link.source;
          const target = typeof link.target === "object" ? link.target.id : link.target;
          return focusId && neighbors.has(source) && neighbors.has(target) ? (link.type === "spouse" ? "#f5b14a" : "#86a6d8") : graphTheme.edge;
        }}
        linkWidth={link => {
          const source = typeof link.source === "object" ? link.source.id : link.source;
          const target = typeof link.target === "object" ? link.target.id : link.target;
          return focusId && neighbors.has(source) && neighbors.has(target) ? 2.2 : 1.2;
        }}
        linkLineDash={link => link.type === "spouse" ? [5, 5] : null}
        nodeRelSize={5}
        nodeCanvasObject={(node, ctx, scale) => {
          const person = node.person;
          const color = colorForPerson(person, colorMode);
          const active = node.id === focusId;
          const isRelated = neighbors.has(node.id);
          const alpha = focusId && !isRelated ? .18 : (node.matches ? 1 : .3);
          const radius = 4.5 + Math.min(5, Math.sqrt(node.degree) * 1.35);
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.beginPath(); ctx.arc(node.x, node.y, radius + (active ? Math.sin(performance.now() / 220) * .7 : 0), 0, Math.PI * 2);
          ctx.shadowColor = color; ctx.shadowBlur = active ? 28 : 15;
          ctx.fillStyle = person.status === "Deceased" ? graphTheme.background : color;
          ctx.fill(); ctx.shadowBlur = 0;
          ctx.lineWidth = active ? 2.5 / scale : 1.8 / scale; ctx.strokeStyle = color; ctx.stroke();
          const showLabel = active || isRelated || scale > .7;
          if (showLabel) {
            const label = labelFor(person, lang);
            const fontSize = Math.max(9, Math.min(12, 11 / scale));
            ctx.font = `${active ? 650 : 500} ${fontSize}px system-ui, 'Noto Sans Tamil', sans-serif`;
            const currentWidth = ctx.measureText(label).width;
            const currentBox = { left: node.x - currentWidth / 2, right: node.x + currentWidth / 2, top: node.y + radius + 5, bottom: node.y + radius + fontSize + 11 };
            const collidesWithPriorityLabel = !active && graphData.nodes.some(other => {
              if (other === node || other.x == null || other.y == null) return false;
              const otherIsRelated = neighbors.has(other.id);
              if (!otherIsRelated && scale <= .7) return false;
              const otherLabel = labelFor(other.person, lang);
              ctx.font = `${other.id === focusId ? 650 : 500} ${fontSize}px system-ui, 'Noto Sans Tamil', sans-serif`;
              const otherWidth = ctx.measureText(otherLabel).width;
              const otherRadius = 4.5 + Math.min(5, Math.sqrt(other.degree) * 1.35);
              const otherBox = { left: other.x - otherWidth / 2, right: other.x + otherWidth / 2, top: other.y + otherRadius + 5, bottom: other.y + otherRadius + fontSize + 11 };
              const overlaps = currentBox.left < otherBox.right + 4 && currentBox.right > otherBox.left - 4 && currentBox.top < otherBox.bottom + 3 && currentBox.bottom > otherBox.top - 3;
              return overlaps && (other.id === focusId || (otherIsRelated === isRelated && other.id.localeCompare(node.id) < 0));
            });
            if (collidesWithPriorityLabel) { ctx.restore(); return; }
            ctx.font = `${active ? 650 : 500} ${fontSize}px system-ui, 'Noto Sans Tamil', sans-serif`;
            ctx.textAlign = "center"; ctx.textBaseline = "top";
            const textY = node.y + radius + 7;
            ctx.fillStyle = graphTheme.background; ctx.fillRect(node.x - ctx.measureText(label).width / 2 - 4, textY - 2, ctx.measureText(label).width + 8, fontSize + 5);
            ctx.fillStyle = active ? "#ffffff" : graphTheme.text; ctx.fillText(label, node.x, textY);
          }
          ctx.restore();
        }}
      />
      <div className="obsidian-legend" aria-label="Graph legend">
        <strong>{colorMode === "branch" ? "Branch colour" : "Generation colour"}</strong>
        {legendItems.map(item => <span key={item.label}><i style={{ background: item.color }}/>{item.label}</span>)}
        <span><i className="legend-hollow"/>Deceased</span><span><i className="legend-line"/>Parent / child</span><span><i className="legend-line spouse"/>Spouse</span>
      </div>
      <div className="obsidian-graph-count">{people.length} people · {family.links.length} connections</div>
    </div>
  </section>;
}
