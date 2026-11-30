import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";

type ClaudeEnv = {
  ANTHROPIC_API_KEY: string;
  MCP_AUTH_TOKEN: string;
};

type AnthropicResponse = {
  content?: Array<{ type?: string; text?: string }>;
};

function createServer(env: ClaudeEnv) {
  const server = new McpServer({
    name: "Claude API",
    version: "1.0.0",
  });

  server.registerTool(
    "ask_claude",
    {
      description: "Envía una consulta a Claude y devuelve su respuesta.",
      inputSchema: z.object({
        prompt: z.string().min(1).max(12000),
      }),
    },
    async ({ prompt }) => {
      if (!env.ANTHROPIC_API_KEY) {
        return {
          isError: true,
          content: [{ type: "text", text: "Falta configurar ANTHROPIC_API_KEY en Cloudflare." }],
        };
      }

      let apiResponse: Response;

      try {
        apiResponse = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-api-key": env.ANTHROPIC_API_KEY,
          },
          body: JSON.stringify({
            model: "claude-sonnet-5-5",
            max_tokens: 2048,
            messages: [{ role: "user", content: prompt }],
          }),
        });
      } catch {
        return {
          isError: true,
          content: [{ type: "text", text: "No se pudo contactar con la API de Claude." }],
        };
      }

      if (!apiResponse.ok) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `Claude API devolvió el error HTTP ${apiResponse.status}. Revisa la clave y la facturación de Anthropic.`,
            },
          ],
        };
      }

      const data = (await apiResponse.json()) as AnthropicResponse;
      const answer = (data.content ?? [])
        .filter((item) => item.type === "text")
        .map((item) => item.text ?? "")
        .join("\n")
        .trim();

      return {
        content: [{ type: "text", text: answer || "Claude no devolvió texto." }],
      };
    },
  );

  return server;
}

export default {
  async fetch(request: Request, env: ClaudeEnv, ctx: ExecutionContext) {
    const token = env.MCP_AUTH_TOKEN;

    if (!token || request.headers.get("authorization") !== `Bearer ${token}`) {
      return new Response("Unauthorized", {
        status: 401,
        headers: { "WWW-Authenticate": "Bearer" },
      });
    }

    const handler = createMcpHandler(() => createServer(env));
    return handler(request, env, ctx);
  },
} satisfies ExportedHandler<ClaudeEnv>;
