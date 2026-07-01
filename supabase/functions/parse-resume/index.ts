// Resume parsing with Lovable AI Gateway.
// Input:  { resume_text: string }
// Output: { name, skills, education, experience, projects }
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    // ── Auth ──────────────────────────────────────────────────────────────
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const token = authHeader.replace("Bearer ", "");
    const { data: claims, error: authErr } = await supabase.auth.getClaims(token);
    if (authErr || !claims?.claims) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // ── Input ─────────────────────────────────────────────────────────────
    const body = await req.json();
    const resumeText = String(body?.resume_text ?? "").trim().slice(0, 20000);
    if (!resumeText) {
      return new Response(JSON.stringify({ error: "resume_text is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");

    // ── AI call ───────────────────────────────────────────────────────────
    const systemPrompt = `You are an expert resume parser.
Extract structured information from the raw resume text provided.
Return ONLY the structured data via the provided tool — no prose, no markdown.
Be concise. For skills, return individual skill names (not sentences).
For projects, return short project titles or one-line descriptions.`;

    const userPrompt = `Parse this resume and call the function "submit_parsed_resume":\n\n${resumeText}`;

    const aiRes = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user",   content: userPrompt },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "submit_parsed_resume",
              description: "Return structured data extracted from the resume.",
              parameters: {
                type: "object",
                properties: {
                  name: {
                    type: "string",
                    description: "Full name of the candidate",
                  },
                  skills: {
                    type: "array",
                    items: { type: "string" },
                    description: "List of technical and soft skills (individual items, e.g. ['React', 'Python', 'SQL'])",
                  },
                  education: {
                    type: "string",
                    description: "Highest or most recent education, e.g. 'BTech CSE · IIT Madras · 2024'",
                  },
                  experience: {
                    type: "string",
                    description: "Brief summary of work experience, e.g. '2 years as Frontend Developer at Acme Corp'",
                  },
                  projects: {
                    type: "array",
                    items: { type: "string" },
                    description: "List of project names or one-line descriptions",
                  },
                  headline: {
                    type: "string",
                    description: "A short professional headline, e.g. 'Full-Stack Developer · 3 years experience'",
                  },
                  location: {
                    type: "string",
                    description: "City / country if found in resume",
                  },
                  phone: {
                    type: "string",
                    description: "Phone number if present",
                  },
                },
                required: ["name", "skills", "education", "experience", "projects"],
                additionalProperties: false,
              },
            },
          },
        ],
        tool_choice: { type: "function", function: { name: "submit_parsed_resume" } },
      }),
    });

    // ── Handle AI errors ──────────────────────────────────────────────────
    if (aiRes.status === 429) {
      return new Response(JSON.stringify({ error: "Rate limit reached. Try again in a moment." }), {
        status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (aiRes.status === 402) {
      return new Response(JSON.stringify({ error: "AI credits exhausted." }), {
        status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (!aiRes.ok) {
      const t = await aiRes.text();
      console.error("AI gateway error", aiRes.status, t);
      return new Response(JSON.stringify({ error: "AI gateway error" }), {
        status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const data = await aiRes.json();
    const toolCall = data?.choices?.[0]?.message?.tool_calls?.[0];
    if (!toolCall) {
      return new Response(JSON.stringify({ error: "No structured response from AI" }), {
        status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const args = JSON.parse(toolCall.function.arguments);

    return new Response(
      JSON.stringify({
        name:       String(args.name       ?? "").trim(),
        skills:     Array.isArray(args.skills)   ? args.skills.filter(Boolean)   : [],
        education:  String(args.education  ?? "").trim(),
        experience: String(args.experience ?? "").trim(),
        projects:   Array.isArray(args.projects) ? args.projects.filter(Boolean) : [],
        headline:   String(args.headline   ?? "").trim(),
        location:   String(args.location   ?? "").trim(),
        phone:      String(args.phone      ?? "").trim(),
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );

  } catch (e) {
    console.error("parse-resume error", e);
    const msg = e instanceof Error ? e.message : "Unknown error";
    return new Response(JSON.stringify({ error: msg }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
