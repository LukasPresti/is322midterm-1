import Anthropic from "@anthropic-ai/sdk";
import type { NextRequest } from "next/server";
import { orchestrateChatTurn } from "@/lib/chat/orchestrator";
import { createAnthropicProvider } from "@/lib/chat/anthropic-client";
import { withProviderErrorMapping, withProviderTiming } from "@/lib/chat/provider-decorators";
import { successJson, errorJson } from "@/lib/chat/http-facade";
import { logEvent } from "@/lib/observability/logger";

const SYSTEM_PROMPT = `You are an Expert Full-Stack Web Developer. 
Your objective is to take the user's spoken instructions and build a complete, fully functional, beautifully styled, single-file HTML website.

Requirements for your output:
1. It MUST be a complete HTML5 document.
2. It MUST include embedded <style> CSS that makes the site look incredibly modern, sleek, and premium.
3. It MUST include embedded <script> tags for any javascript functionality requested.
4. If you need to perform calculations to answer the prompt, use the calculator tool.
5. YOU MUST use the github_publisher tool to deploy the final code and return the live URL to the user in your response text.
6. The user is asking you via voice commands, so be concise and conversational when responding, but make sure you fully describe what you built and provide the URL.`;

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { transcript, editFilename, editContent, authConfig, anthropicKey } = body;

    const apiKey = anthropicKey || process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      return errorJson(new Error("Missing Anthropic API Key"));
    }

    let userMessageText = `Build a website based on these instructions:\n\n${transcript}`;
    
    if (editContent) {
      userMessageText = `Here is the EXISTING website code:\n\n${editContent}\n\n=== END EXISTING CODE ===\n\nNow, modify this code based on the following instructions: ${transcript}\nRemember to deploy to github_publisher using filename: ${editFilename}`;
    }

    const conversation: Anthropic.MessageParam[] = [
      {
        role: "user",
        content: userMessageText,
      }
    ];

    const client = new Anthropic({ apiKey });
    const provider = withProviderTiming(
      withProviderErrorMapping(createAnthropicProvider(client)),
      ({ durationMs, isError }) => {
        logEvent("info", "provider.call", {
          route: "/api/builder",
          requestId: "anon",
          durationMs,
          isError,
        });
      },
    );

    const reply = await orchestrateChatTurn({
      provider,
      conversation,
      toolChoice: { type: "auto" },
      authConfig,
    });

    return new Response(JSON.stringify({ reply }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  } catch (error) {
    console.error("Builder Error:", error);
    return errorJson(error instanceof Error ? error : new Error("Unknown Error"));
  }
}
