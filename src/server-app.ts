import express from "express";
import { Mistral } from "@mistralai/mistralai";
import Groq from "groq-sdk";
import dotenv from "dotenv";

dotenv.config();

const app = express();
app.use(express.json());

// Groq API Route
app.post("/api/groq/chat", async (req, res) => {
  try {
    const { message, messages = [], model = "llama-3.3-70b-versatile" } = req.body;
    const apiKey = process.env.GROQ_API_KEY;

    if (!apiKey) {
      return res.status(400).json({ error: "Groq API key is not configured on the server." });
    }

    const groq = new Groq({ apiKey });

    const chatMessages = messages.length > 0 
      ? [...messages, { role: "user", content: message }]
      : [{ role: "user", content: message }];

    const response = await groq.chat.completions.create({
      model: model,
      messages: chatMessages,
    });

    const reply = response.choices?.[0]?.message?.content || "No response content";
    res.json({ reply });
  } catch (error: any) {
    console.error("Groq Error:", error);
    res.status(500).json({ error: error.message || "Failed to get response from Groq AI" });
  }
});

// Mistral AI API Route
app.post("/api/mistral/chat", async (req, res) => {
  try {
    const { message, messages = [], model = "mistral-small-latest" } = req.body;
    const apiKey = process.env.MISTRAL_API_KEY;

    if (!apiKey) {
      return res.status(400).json({ error: "Mistral API key is not configured on the server." });
    }

    const client = new Mistral({ apiKey });

    const chatMessages = messages.length > 0 
      ? [...messages, { role: "user", content: message }]
      : [{ role: "user", content: message }];

    const response = await client.chat.complete({
      model: model,
      messages: chatMessages,
    });

    const reply = response.choices?.[0]?.message?.content || "No response content";
    res.json({ reply });
  } catch (error: any) {
    console.error("Mistral Error:", error);
    res.status(500).json({ error: error.message || "Failed to get response from Mistral AI" });
  }
});

// Health check
app.get("/api/health", (req, res) => {
  res.json({ status: "ok" });
});

export default app;
