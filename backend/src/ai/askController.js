const { getClient, MODEL } = require("./openaiClient");
const { buildSystemPrompt } = require("./systemPrompt");
const { runSelect, runInsert } = require("./queryTool");
const financeService = require("./financeService");
const logging = require("../utils/logging");


const MAX_ITERATIONS = 6; // vueltas del bucle (llamada API + ejecución de tools)
const MAX_PREGUNTA = 2000;

// Definición de la tool para OpenAI Chat Completions (function calling).
const TOOLS = [
  {
    type: "function",
    function: {
      name: "consultar_bd",
      description:
        "Ejecuta una consulta SQL de SOLO LECTURA (SELECT) sobre la base de datos de finanzas y devuelve las filas como JSON. " +
        "Úsala para obtener cualquier dato antes de responder al usuario. " +
        "Solo se admiten sentencias SELECT/WITH; cualquier otra cosa (INSERT, UPDATE, DELETE, DDL, SET, ...) se rechaza. " +
        "Dialecto MariaDB. Una sola sentencia, sin ';' final.",
      parameters: {
        type: "object",
        properties: {
          sql: { type: "string", description: "La consulta SELECT a ejecutar." },
        },
        required: ["sql"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "insertar_bd",
      description:
        "Ejecuta una sentencia SQL INSERT sobre la base de datos de finanzas y devuelve el resultado. " +
        "Úsala para crear nuevos registros (gastos/ingresos) o categorías. " +
        "Solo se admiten sentencias INSERT; cualquier otra cosa (SELECT, UPDATE, DELETE, DDL, SET, ...) se rechaza. " +
        "IMPORTANTE: para la columna `user` usa SIEMPRE la variable `@uid` (no un uuid literal); el backend la fija a partir del usuario autenticado. " +
        "IMPORTANTE: si el usuario indica la fecha del gasto/ingreso (p. ej. '19/06/2026' o una lista de fechas), inclúyela en la columna `fecha` (formato YYYY-MM-DD). " +
        "`fecha` es la fecha real del movimiento; NUNCA la omitas cuando el usuario da una fecha, y NUNCA la confundas con `created_at`/`updated_at` (auditoría automática de la fila, no se incluyen en el INSERT). " +
        "Ejemplo: INSERT INTO registros (id, concepto, observaciones, categoria, categoria_id, tipo, cantidad, fecha, user) " +
        "VALUES (UUID(), 'Cena', 'restaurante', 'Ocio', NULL, 'gasto', 24.50, '2026-06-19', @uid). " +
        "Dialecto MariaDB. Una sola sentencia, sin ';' final.",
      parameters: {
        type: "object",
        properties: {
          sql: {
            type: "string",
            description: "La sentencia INSERT a ejecutar. Usa @uid para la columna user.",
          },
        },
        required: ["sql"],
        additionalProperties: false,
      },
    },
  },
{
  type: "function",
  function: {
    name: "create_financial_chart",
    description:
      "Genera un gráfico financiero utilizando datos reales " +
      "de la base de datos del usuario autenticado. " +
      "Úsala cuando el usuario solicite un gráfico, " +
      "una evolución temporal o una distribución visual. " +
      "El tipo bar_grouped compara ingresos y gastos lado a lado por cada grupo.",
    parameters: {
      type: "object",
      properties: {
        chartType: {
          type: "string",
          description: "Usa bar_grouped para comparar ingresos y gastos por grupo.",
          enum: ["line", "bar", "bar_grouped", "pie"]
        },
        title: {
          type: "string"
        },
        metric: {
          type: "string",
          enum: ["ingresos", "gastos", "balance"]
        },
        groupBy: {
          type: "string",
          enum: ["mes", "categoria", "ano"]
        },
        startDate: {
          type: "string",
          description: "Fecha inicial YYYY-MM-DD"
        },
        endDate: {
          type: "string",
          description: "Fecha final YYYY-MM-DD"
        }
      },
      required: [
        "chartType",
        "title",
        "metric",
        "groupBy",
        "startDate",
        "endDate"
      ],
      additionalProperties: false
    }
  }
}
];


// Ejecuta una tool_call: consultar_bd -> runSelect, insertar_bd -> runInsert.
// `userUuid` viene del token (verifyToken) y se pasa a los INSERT como @uid.
async function ejecutarConsulta(tc, consultas, userUuid) {
  const nombre = tc.function.name;

  let sql;
  try {
    sql = JSON.parse(tc.function.arguments || "{}").sql;
  } catch {
    consultas.push({ tool: nombre, error: "argumentos JSON no válidos" });
    return { role: "tool", tool_call_id: tc.id, content: "Error: argumentos JSON no válidos" };
  }

  try {
    if (nombre === "insertar_bd") {
      const { affectedRows, insertId } = await runInsert(sql, userUuid);
      consultas.push({ tool: nombre, sql, insertadas: affectedRows });
      return {
        role: "tool",
        tool_call_id: tc.id,
        content: JSON.stringify({ ok: true, affectedRows, insertId }),
      };
    }

    // consultar_bd (SELECT) por defecto
    const { rows, truncated } = await runSelect(sql);
    consultas.push({ tool: nombre, sql, filas: rows.length, truncada: truncated });
    return {
      role: "tool",
      tool_call_id: tc.id,
      content: JSON.stringify({ rows, truncated }),
    };
  } catch (e) {
    consultas.push({ tool: nombre, sql, error: e.message });
    return {
      role: "tool",
      tool_call_id: tc.id,
      content: `Error ejecutando la consulta: ${e.message}`,
    };
  }
}

async function ask(req, res) {
  const pregunta = String((req.body && req.body.pregunta) || "").trim();

  if (!pregunta) {
    return res.status(400).json({ message: "Falta 'pregunta' en el body" });
  }
  if (pregunta.length > MAX_PREGUNTA) {
    return res
      .status(400)
      .json({ message: `La pregunta no puede superar ${MAX_PREGUNTA} caracteres` });
  }

  let client;
  try {
    client = getClient();
  } catch (e) {
    return res
      .status(503)
      .json({ message: "El bot no está configurado (falta OPENAI_API_KEY)" });
  }

  const messages = [
    { role: "system", content: buildSystemPrompt() },
    { role: "user", content: pregunta },
  ];
  const consultas = [];
  const components = [];
  const toolErrors = [];

  try {
    let choice;
    let iteraciones = 0;

    for (; iteraciones < MAX_ITERATIONS; iteraciones++) {
      const completion = await client.chat.completions.create({
        model: MODEL,
        messages,
        tools: TOOLS,
        tool_choice: "auto",
      });

      choice = completion.choices[0];
      logging.info("[Modelo choice.message]", choice.message)
      logging.info("[Modelo choice.message.tool_calls]", choice.message.tool_calls)
      logging.info("Iteración %d: finish_reason=%s, tool_calls=%d", iteraciones, choice.finish_reason, (choice.message.tool_calls || []).length);
      const msg = choice.message;

      messages.push({
        role: "assistant",
        content: msg.content ?? null,
        ...(msg.tool_calls ? { tool_calls: msg.tool_calls } : {}),
      });

      if (msg.refusal) {
        return res.status(200).json({
          respuesta: msg.refusal,
          consultas,
          finish_reason: "refusal",
        });
      }
      if (choice.finish_reason === "content_filter") {
        return res.status(200).json({
          respuesta: "No puedo ayudarte con esa petición.",
          consultas,
          finish_reason: "content_filter",
        });
      }

      const toolCalls = (msg.tool_calls || []).filter(
        (tc) =>
          tc.type === "function" &&
          TOOLS.some((tool) => tool.function.name === tc.function.name)
      );
      const otras = (msg.tool_calls || []).filter((tc) => !toolCalls.includes(tc));
      for (const tc of otras) {
        messages.push({
          role: "tool",
          tool_call_id: tc.id,
          content: "Herramienta no disponible",
        });
      }

      if (toolCalls.length === 0) break;
    for (const tc of toolCalls) {

      if (tc.function.name === "create_financial_chart") {

        try {
          const args = JSON.parse(tc.function.arguments);

          const chart = await createFinancialChart(args, req.userUuid);

          components.push(chart);

          messages.push({
            role: "tool",
            tool_call_id: tc.id,
            content: JSON.stringify({
              ok: true,
              message: "Gráfico generado correctamente",
              title: chart.title,
              data: chart.data
            })
          });

        } catch (e) {
          logging.error("Error en create_financial_chart:", e);
          toolErrors.push(e.message);

          messages.push({
            role: "tool",
            tool_call_id: tc.id,
            content: JSON.stringify({
              ok: false,
              error: e.message
            })
          });

        }

      } else {
        messages.push(
          await ejecutarConsulta(tc, consultas, req.userUuid)
        );

      }
    }
    }

    const respuestaModelo = (choice.message.content || "").trim();
    const respuesta =
      respuestaModelo ||
      (components.length > 0
        ? `He generado el gráfico «${components[components.length - 1].title}».`
        : toolErrors.length > 0
        ? `No he podido generar el gráfico: ${toolErrors[toolErrors.length - 1]}`
        : "(el bot no devolvió texto)");
    return res.status(200).json({
      respuesta,
      consultas,
      components,
      finish_reason: choice.finish_reason,
      iteraciones: iteraciones + 1,
      truncado_por_iteraciones: iteraciones >= MAX_ITERATIONS,
    });
  } catch (err) {
    console.error("Error en /ai/ask:", err && err.message ? err.message : err);
    return res
      .status(502)
      .json({ message: "Error al consultar el bot", detail: err && err.message });
  }
}

async function createFinancialChart(args, userUuid) {

  const data = await financeService.getAggregatedData({
    metric: args.metric,
    groupBy: args.groupBy,
    startDate: args.startDate,
    endDate: args.endDate,
    grouped: args.chartType === "bar_grouped",
    userUuid
  });

  return {
    type: "chart",
    chartType: args.chartType,
    title: args.title,
    metric: args.metric,
    data
  };
}
module.exports = { ask };
