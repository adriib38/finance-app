import { useState, useRef, useEffect, useCallback, useContext } from "react";
import { createPortal } from "react-dom";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkBreaks from "remark-breaks";
import { ResponsiveContainer } from "recharts";
import { askBot } from "../../services/AiService";
import { RegistrosContext } from "../../context/RegistrosContext";
import FinancialBarChart from "./charts/FinancialBarChart";
import FinancialGroupedBarChart from "./charts/FinancialGroupedBarChart";
import FinancialLineChart from "./charts/FinancialLineChart";
import FinancialPieChart from "./charts/FinancialPieChart";
import { METRIC_COLORS } from "./charts/chartUtils";
import "./style.css";

const SUGERENCIAS = [
  "¿Cuánto he gastado este mes?",
  "¿Cuál es mi balance de 2026?",
  "Top 5 categorías de gasto del año",
  "¿En qué categoría gasto más?",
];

let _id = 0;
const nextId = () => (_id += 1);

function FinancialChart({ chart }) {
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (!expanded) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === "Escape") setExpanded(false);
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [expanded]);

  return (
    <>
      <FinancialChartDisplay chart={chart} onExpand={() => setExpanded(true)} />
      {expanded &&
        createPortal(
          <div
            className="bot-chart-modal"
            role="presentation"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setExpanded(false);
            }}
          >
            <section
              className="bot-chart-modal__panel"
              role="dialog"
              aria-modal="true"
              aria-labelledby="bot-chart-modal-title"
            >
              <header className="bot-chart-modal__header">
                <h2 id="bot-chart-modal-title">{chart.title}</h2>
                <button
                  type="button"
                  className="bot-chart-modal__close"
                  onClick={() => setExpanded(false)}
                  aria-label="Cerrar gráfico ampliado"
                  autoFocus
                >
                  ×
                </button>
              </header>
              <FinancialChartDisplay chart={chart} expanded />
            </section>
          </div>,
          document.body
        )}
    </>
  );
}

function FinancialChartDisplay({ chart, expanded = false, onExpand }) {
  const metricColor = METRIC_COLORS[chart.metric] || "#0f766e";
  const data = Array.isArray(chart.data) ? chart.data : [];
  const chartData = data.map((item) => ({
    ...item,
    value: Number(item.value) || 0,
    ingresos: Number(item.ingresos) || 0,
    gastos: Number(item.gastos) || 0,
  }));
  const ChartComponent =
    {
      pie: FinancialPieChart,
      bar_grouped: FinancialGroupedBarChart,
      line: FinancialLineChart,
      bar: FinancialBarChart,
    }[chart.chartType] || FinancialBarChart;

  return (
    <section
      className={`bot-financial-chart${expanded ? " bot-financial-chart--expanded" : ""}`}
    >
      <div className="bot-financial-chart__header">
        {!expanded && <h3>{chart.title}</h3>}
        {onExpand && (
          <button
            type="button"
            className="bot-financial-chart__expand"
            onClick={onExpand}
            aria-label={`Ampliar gráfico: ${chart.title}`}
            title="Ampliar gráfico"
          >
            ⛶
          </button>
        )}
      </div>
      {chartData.length === 0 ? (
        <p>No hay datos para mostrar en este periodo.</p>
      ) : (
        <div className="bot-financial-chart__plot">
          <ResponsiveContainer width="100%" height={expanded ? "100%" : 280}>
            <ChartComponent data={chartData} metric={chart.metric} color={metricColor} />
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}

function ConsultasSQL({ consultas }) {
  const [open, setOpen] = useState(false);
  if (!consultas || consultas.length === 0) return null;

  return (
    <div className="bot-consultas">
      <button
        type="button"
        className="bot-consultas-toggle"
        onClick={() => setOpen((o) => !o)}
      >
        {open ? "▾" : "▸"} {consultas.length} consulta{consultas.length > 1 ? "s" : ""} SQL
      </button>
      {open && (
        <ul className="bot-consultas-list">
          {consultas.map((c, i) => (
            <li key={i}>
              <code>{c.sql || "(sin SQL)"}</code>
              <span className={c.error ? "bot-consulta-err" : "bot-consulta-ok"}>
                {c.error
                  ? `error: ${c.error}`
                  : c.insertadas !== undefined
                  ? `${c.insertadas} fila${c.insertadas === 1 ? "" : "s"} insertada${
                      c.insertadas === 1 ? "" : "s"
                    }`
                  : `${c.filas} fila${c.filas === 1 ? "" : "s"}${
                      c.truncada ? " · truncada" : ""
                    }`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Interfaz de chat de Agustín. Se usa tanto en la página dedicada (/bot)
// como en el widget flotante disponible desde cualquier pestaña.
function BotChat({ onClose, autoFocus = true, variant = "widget" }) {
  const isPage = variant === "page";
  const [messages, setMessages] = useState([
    {
      id: nextId(),
      role: "bot",
      text:
        "¡Hola! Soy Agustín, tu asistente financiero. Pregúntame sobre tus gastos, ingresos, categorías o balances y consultaré tus datos por ti.",
    },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef(null);
  const inputRef = useRef(null);
  const { recargarRegistros } = useContext(RegistrosContext);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages, loading]);

  useEffect(() => {
    if (autoFocus && inputRef.current) inputRef.current.focus();
  }, [autoFocus]);

  const enviar = useCallback(
    async (texto) => {
      const pregunta = (texto ?? input).trim();
      if (!pregunta || loading) return;

      setInput("");
      setMessages((m) => [...m, { id: nextId(), role: "user", text: pregunta }]);
      setLoading(true);

      try {
        const { data } = await askBot(pregunta);
        setMessages((m) => [
          ...m,
          {
            id: nextId(),
            role: "bot",
            text: data.respuesta || "(sin respuesta)",
            consultas: data.consultas,
            components: data.components,
          },
        ]);

        // Si el bot ha insertado algo, refresca la lista de registros de la app.
        const huboInsert = (data.consultas || []).some(
          (c) => c.tool === "insertar_bd" && !c.error && (c.insertadas ?? 0) > 0
        );
        if (huboInsert && recargarRegistros) recargarRegistros();
      } catch (e) {
        const msg =
          e.status === 503
            ? "El bot no está configurado en el servidor (falta la API key de OpenAI)."
            : e.message || "No he podido responder. Inténtalo de nuevo.";
        setMessages((m) => [...m, { id: nextId(), role: "error", text: msg }]);
      } finally {
        setLoading(false);
        if (inputRef.current) inputRef.current.focus();
      }
    },
    [input, loading, recargarRegistros]
  );

  const onKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      enviar();
    }
  };

  return (
    <div className={`bot-window${isPage ? " bot-window--page" : ""}`}>
      {!isPage && (
        <header className="bot-header">
          <span className="bot-avatar" aria-hidden="true">
            🕵️
          </span>
          <div className="bot-header-info">
            <strong>Agustín</strong>
            <span className="bot-status">● gpt-4o-mini</span>
          </div>
          {onClose && (
            <button
              type="button"
              className="bot-close"
              onClick={onClose}
              aria-label="Cerrar chat"
            >
              ✕
            </button>
          )}
        </header>
      )}

      <div className="bot-messages" ref={scrollRef}>
        {isPage && messages.length === 1 && !loading && (
          <div className="bot-page-prompt">
            <h1>¿Qué quieres saber sobre tus datos?</h1>
            <p>Pregunta sobre tus gastos, ingresos o cómo evoluciona tu balance.</p>
          </div>
        )}
        {messages
          .filter((_, index) => !isPage || index > 0)
          .map((m) => (
            <div key={m.id} className={`bot-row bot-row--${m.role}`}>
              {!isPage && m.role !== "user" && (
                <span className="bot-avatar bot-avatar--sm" aria-hidden="true">
                  🕵️
                </span>
              )}
              <div className={`bot-bubble bot-bubble--${m.role}`}>
                <div className="bot-text">
                  <ReactMarkdown remarkPlugins={[remarkGfm, remarkBreaks]}>
                    {m.text}
                  </ReactMarkdown>
                </div>
                {m.role === "bot" &&
                  m.components?.map((component, index) =>
                    component.type === "chart" ? (
                      <FinancialChart key={`${m.id}-chart-${index}`} chart={component} />
                    ) : null
                  )}
                {m.role === "bot" && <ConsultasSQL consultas={m.consultas} />}
              </div>
            </div>
          ))}

        {loading && (
          <div className="bot-row bot-row--bot">
            {!isPage && (
              <span className="bot-avatar bot-avatar--sm" aria-hidden="true">
                🕵️
              </span>
            )}
            <div className="bot-bubble bot-bubble--bot">
              <span className="bot-typing">
                <i />
                <i />
                <i />
              </span>
            </div>
          </div>
        )}
      </div>

      {messages.length <= 1 && !loading && (
        <div className="bot-sugerencias">
          {SUGERENCIAS.map((s) => (
            <button
              key={s}
              type="button"
              className="bot-chip"
              onClick={() => enviar(s)}
            >
              {s}
            </button>
          ))}
        </div>
      )}

      <div className="bot-input">
        <textarea
          ref={inputRef}
          rows={1}
          placeholder="Pregúntame sobre tus finanzas…"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={onKeyDown}
          disabled={loading}
        />
        <button
          type="button"
          className="bot-send"
          onClick={() => enviar()}
          disabled={loading || !input.trim()}
          aria-label="Enviar"
        >
          ➤
        </button>
      </div>
    </div>
  );
}

export default BotChat;
