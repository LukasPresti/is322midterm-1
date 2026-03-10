import type Anthropic from "@anthropic-ai/sdk";
import { calculate, isCalculatorOperation } from "@/lib/calculator";
import { executeGithubPublisherTool, type GithubPublisherToolArgs } from "../../../mcp/github-publisher-tool";

export const CALCULATOR_TOOL: Anthropic.Tool = {
  name: "calculator",
  description:
    "Performs arithmetic. Mandatory for every math calculation. Use for add, subtract, multiply, divide.",
  input_schema: {
    type: "object",
    properties: {
      operation: {
        type: "string",
        enum: ["add", "subtract", "multiply", "divide"],
      },
      a: { type: "number" },
      b: { type: "number" },
    },
    required: ["operation", "a", "b"],
    additionalProperties: false,
  },
};

export const GITHUB_PUBLISHER_TOOL: Anthropic.Tool = {
  name: "github_publisher",
  description: "Publishes HTML code to GitHub. Must be used to deploy the final generated website HTML.",
  input_schema: {
    type: "object",
    properties: {
      filename: { type: "string" },
      content: { type: "string" },
      sha: { type: "string" },
      commitMessage: { type: "string" }
    },
    required: ["filename", "content"],
    additionalProperties: false,
  }
};

function runCalculatorTool(input: unknown) {
  if (typeof input !== "object" || input === null) {
    throw new Error("Calculator input must be an object.");
  }

  const payload = input as Record<string, unknown>;
  const operation = payload.operation;
  const a = payload.a;
  const b = payload.b;

  if (!isCalculatorOperation(operation)) {
    throw new Error("Invalid operation. Use add, subtract, multiply, or divide.");
  }

  if (typeof a !== "number" || typeof b !== "number") {
    throw new Error("Calculator arguments a and b must be numbers.");
  }

  return calculate(operation, a, b);
}

export function createToolResults(toolUses: Anthropic.Messages.ToolUseBlock[], authConfig?: any) {
  return Promise.all(toolUses.map<Promise<Anthropic.Messages.ToolResultBlockParam>>(async (toolUse) => {
    try {
      let result;
      if (toolUse.name === "calculator") {
        result = runCalculatorTool(toolUse.input);
      } else if (toolUse.name === "github_publisher") {
        const payload = toolUse.input as GithubPublisherToolArgs;
        result = await executeGithubPublisherTool({
          ...payload,
          pat: authConfig?.pat,
          owner: authConfig?.owner,
          repo: authConfig?.repo
        });
      } else {
        throw new Error(`Unknown tool: ${toolUse.name}`);
      }

      return {
        type: "tool_result" as const,
        tool_use_id: toolUse.id,
        content: JSON.stringify(result),
      };
    } catch (error) {
      return {
        type: "tool_result" as const,
        tool_use_id: toolUse.id,
        content: error instanceof Error ? error.message : "Tool failed.",
        is_error: true,
      };
    }
  }));
}
