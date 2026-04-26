import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { 
  Plus, 
  MessageSquare, 
  PanelLeftClose,
  PanelLeftOpen,
  Settings, 
  Trash2, 
  Menu, 
  X, 
  ChevronDown,
  ChevronRight,
  Moon,
  Sun,
  MoreVertical,
  Layers,
  Copy,
  User,
  ArrowUp
} from "lucide-react";
import { GoogleGenAI } from "@google/genai";
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism';

// Initialize Gemini
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });

type ModelProvider = "gemini" | "mistral";

interface Message {
  role: "user" | "assistant";
  content: string;
  provider: ModelProvider;
  timestamp: Date;
}

interface ChatSession {
  id: string;
  title: string;
  messages: Message[];
  lastModel: string;
  createdAt: Date;
}

export default function App() {
  const [sessions, setSessions] = useState<ChatSession[]>(() => {
    const saved = localStorage.getItem("laadle_sessions");
    return saved ? JSON.parse(saved) : [];
  });
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [provider, setProvider] = useState<ModelProvider>("gemini");
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isDarkMode, setIsDarkMode] = useState(() => {
    return localStorage.getItem("laadle_theme") === "dark";
  });
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [lastRequestTime, setLastRequestTime] = useState<number>(0);
  const [userId] = useState(() => {
    let id = localStorage.getItem("laadle_user_id");
    if (!id) {
      id = Math.random().toString(36).substring(2, 15);
      localStorage.setItem("laadle_user_id", id);
    }
    return id;
  });
  
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    localStorage.setItem("laadle_sessions", JSON.stringify(sessions));
  }, [sessions]);

  useEffect(() => {
    localStorage.setItem("laadle_theme", isDarkMode ? "dark" : "light");
  }, [isDarkMode]);

  const activeSession = sessions.find(s => s.id === activeSessionId);
  const messages = activeSession ? activeSession.messages : [];

  const toggleTheme = () => {
    setIsDarkMode(!isDarkMode);
  };

  const scrollToBottom = () => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isLoading]);

  const handleSend = async () => {
    if (!input.trim() || isLoading) return;

    // Rate limiting: 2 seconds cooldown
    const now = Date.now();
    if (now - lastRequestTime < 2000) {
      const rateLimitMessage: Message = {
        role: "assistant",
        content: "Slow down bro 😅. Please wait a moment before sending another message.",
        provider: provider,
        timestamp: new Date(),
      };
      
      const sessId = activeSessionId || now.toString();
      if (!activeSessionId) {
        const newSession: ChatSession = {
          id: sessId,
          title: "Rate Limit Hint",
          messages: [rateLimitMessage],
          lastModel: "System",
          createdAt: new Date(),
        };
        setSessions(prev => [newSession, ...prev]);
        setActiveSessionId(sessId);
      } else {
        setSessions(prev => prev.map(s => 
          s.id === sessId 
            ? { ...s, messages: [...s.messages, rateLimitMessage] }
            : s
        ));
      }
      return;
    }
    setLastRequestTime(now);

    const userMessage: Message = {
      role: "user",
      content: input,
      provider: provider,
      timestamp: new Date(),
    };

    let sessionId = activeSessionId;
    
    // If no active session, create one
    if (!sessionId) {
      sessionId = Date.now().toString();
      const newSession: ChatSession = {
        id: sessionId,
        title: input.trim().slice(0, 40) + (input.length > 40 ? "..." : ""),
        messages: [userMessage],
        lastModel: provider === 'gemini' ? 'Laadle Tez' : 'Laadle Smart',
        createdAt: new Date(),
      };
      setSessions(prev => [newSession, ...prev]);
      setActiveSessionId(sessionId);
    } else {
      // Add message to existing session
      setSessions(prev => prev.map(s => 
        s.id === sessionId 
          ? { ...s, messages: [...s.messages, userMessage] }
          : s
      ));
    }

    const currentInput = input;
    setInput("");
    setIsLoading(true);

    try {
      let reply = "";

      if (provider === "gemini") {
        const systemInstruction = `You are LaadleAI, an intelligent and helpful assistant.
Instructions:
* Always refer to previous messages in the conversation to understand context.
* If the user shares their name, remember it and use it in future replies naturally.
* If the user asks “What is my name?”, answer based on earlier messages.
* Do not forget or contradict previously given information.
* If no prior information exists, politely say you don’t know instead of guessing.
Keep responses clear, natural, and slightly conversational.`;

        // Format history for Gemini
        const history = messages.map(m => ({
          role: m.role === "user" ? "user" : "model",
          parts: [{ text: m.content }]
        }));

        const response = await ai.models.generateContent({
          model: "gemini-3-flash-preview",
          contents: [...history, { role: "user", parts: [{ text: currentInput }] }],
          config: {
            systemInstruction
          }
        });
        
        reply = response.text || "No response from AI.";
      } else {
        const history = messages.map(m => ({
          role: m.role,
          content: m.content
        }));

        const res = await fetch("/api/groq/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ 
            message: currentInput,
            messages: history,
            userId: userId
          }),
        });
        const data = await res.json();
        if (data.error) throw new Error(data.error);
        reply = data.reply;
      }

      const assistantMessage: Message = {
        role: "assistant",
        content: reply,
        provider: provider,
        timestamp: new Date(),
      };

      setSessions(prev => prev.map(s => 
        s.id === sessionId 
          ? { ...s, messages: [...s.messages, assistantMessage] }
          : s
      ));
    } catch (error: any) {
      console.error("Chat Error:", error);
      const errorMessage: Message = {
        role: "assistant",
        content: `Error: ${error.message || "Something went wrong."}`,
        provider: provider,
        timestamp: new Date(),
      };
      setSessions(prev => prev.map(s => 
        s.id === sessionId 
          ? { ...s, messages: [...s.messages, errorMessage] }
          : s
      ));
    } finally {
      setIsLoading(false);
    }
  };

  const clearChat = () => {
    setActiveSessionId(null);
  };

  const clearAllHistory = () => {
    setSessions([]);
    setActiveSessionId(null);
  };

  return (
    <div className={`flex h-screen font-sans overflow-hidden transition-colors duration-300 ${isDarkMode ? "bg-[#111] text-white" : "bg-white text-neutral-900"}`}>
      {/* Sidebar */}
      <AnimatePresence mode="wait">
        {isSidebarOpen && (
          <motion.aside
            initial={{ x: -280, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: -280, opacity: 0 }}
            className={`w-70 border-r flex flex-col z-20 transition-colors ${isDarkMode ? "bg-[#171717] border-neutral-800" : "bg-[#F9F9F9] border-neutral-200"}`}
          >
            <div className="p-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${isDarkMode ? "bg-white" : "bg-black"}`}>
                  <Layers className={`w-5 h-5 ${isDarkMode ? "text-black" : "text-white"}`} />
                </div>
                <h1 className="font-bold text-[16px] tracking-tight">LaadleAi</h1>
              </div>
              <button 
                onClick={() => setIsSidebarOpen(false)}
                className={`p-1.5 rounded-md transition-colors ${isDarkMode ? "hover:bg-neutral-800 text-neutral-400" : "hover:bg-neutral-200 text-neutral-500"}`}
                title="Close sidebar"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            </div>

            <div className={`flex-1 overflow-y-auto px-3 py-4 space-y-1 ${isDarkMode ? "scrollbar-dark" : "scrollbar-light"}`}>
              <button 
                onClick={clearChat}
                className={`w-full flex items-center gap-3 p-3 rounded-xl mb-4 transition-all border ${
                  isDarkMode 
                    ? "bg-neutral-800 border-neutral-700 text-white hover:bg-neutral-700" 
                    : "bg-white border-neutral-200 text-neutral-800 hover:shadow-sm"
                }`}
              >
                <Plus className="w-4 h-4" />
                <span className="text-[13px] font-bold">New Chat</span>
              </button>

              <div className={`text-[11px] font-bold uppercase tracking-widest px-3 mb-2 ${isDarkMode ? "text-neutral-500" : "text-neutral-400"}`}>
                History
              </div>
              {sessions.length === 0 ? (
                <div className={`text-[12px] px-3 py-4 text-center ${isDarkMode ? "text-neutral-600" : "text-neutral-400"}`}>
                  No conversations yet
                </div>
              ) : (
                sessions.map((session) => (
                  <button 
                    key={session.id}
                    onClick={() => setActiveSessionId(session.id)}
                    className={`w-full flex flex-col items-start p-3 rounded-xl transition-all group text-left ${
                      activeSessionId === session.id
                        ? (isDarkMode ? "bg-neutral-800" : "bg-neutral-200")
                        : (isDarkMode ? "hover:bg-neutral-800/50" : "hover:bg-neutral-200/50")
                    }`}
                  >
                    <div className="flex items-center gap-2 w-full">
                      <div className={`w-2 h-2 rounded-full shrink-0 ${session.lastModel.includes('Smart') ? 'bg-emerald-500' : 'bg-blue-500'}`} />
                      <span className={`text-[13px] font-medium truncate ${isDarkMode ? "text-neutral-200" : "text-neutral-700"}`}>{session.title}</span>
                    </div>
                    <span className={`text-[11px] ml-4 transition-colors ${isDarkMode ? "text-neutral-500 group-hover:text-neutral-300" : "text-neutral-400 group-hover:text-neutral-600"}`}>
                      {session.lastModel}
                    </span>
                  </button>
                ))
              )}
            </div>

            <div className={`p-4 border-t flex flex-col gap-2 ${isDarkMode ? "border-neutral-800" : "border-neutral-200"}`}>
               <button 
                 onClick={() => setIsSettingsOpen(true)}
                 className={`flex items-center gap-3 text-[13px] font-medium px-3 py-2 rounded-lg transition-colors ${isDarkMode ? "text-neutral-400 hover:text-white hover:bg-neutral-800" : "text-neutral-600 hover:text-black hover:bg-neutral-100"}`}
               >
                 <Settings className="w-4 h-4" />
                 Settings
               </button>
               <div className={`px-3 py-2 mt-2 text-[10px] font-medium uppercase tracking-[0.2em] text-center opacity-50 ${isDarkMode ? "text-neutral-500" : "text-neutral-400"}`}>
                 Made by A.N Tech
               </div>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Settings Modal */}
      <AnimatePresence>
        {isSettingsOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className={`w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden ${isDarkMode ? "bg-[#171717] border border-neutral-800" : "bg-white border border-neutral-200"}`}
            >
              <div className="p-6 flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800">
                <h2 className="text-xl font-bold flex items-center gap-2">
                  <Settings className="w-5 h-5" />
                  Settings
                </h2>
                <button 
                  onClick={() => setIsSettingsOpen(false)}
                  className={`p-1.5 rounded-lg transition-colors ${isDarkMode ? "hover:bg-neutral-800 text-neutral-400" : "hover:bg-neutral-100 text-neutral-500"}`}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              
              <div className="p-6 space-y-6">
                <div className="space-y-4">
                  <h3 className={`text-xs font-bold uppercase tracking-wider ${isDarkMode ? "text-neutral-500" : "text-neutral-400"}`}>General</h3>
                  
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium">Dark Mode</p>
                      <p className={`text-xs ${isDarkMode ? "text-neutral-500" : "text-neutral-400"}`}>Adjust the interface appearance</p>
                    </div>
                    <button 
                      onClick={toggleTheme}
                      className={`relative w-12 h-6 rounded-full transition-colors ${isDarkMode ? "bg-blue-600" : "bg-neutral-200"}`}
                    >
                      <motion.div 
                        animate={{ x: isDarkMode ? 24 : 4 }}
                        className="absolute top-1 left-0 w-4 h-4 bg-white rounded-full shadow-sm"
                      />
                    </button>
                  </div>

                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium">Clear History</p>
                      <p className={`text-xs ${isDarkMode ? "text-neutral-500" : "text-neutral-400"}`}>Delete all conversation data</p>
                    </div>
                    <button 
                      onClick={() => {
                        clearAllHistory();
                        setIsSettingsOpen(false);
                      }}
                      className="px-3 py-1.5 text-xs font-bold text-red-500 bg-red-500/10 hover:bg-red-500/20 rounded-lg transition-colors"
                    >
                      Clear All
                    </button>
                  </div>
                </div>

                <div className="space-y-4">
                  <h3 className={`text-xs font-bold uppercase tracking-wider ${isDarkMode ? "text-neutral-500" : "text-neutral-400"}`}>About</h3>
                  <div className={`p-4 rounded-xl text-xs space-y-2 ${isDarkMode ? "bg-neutral-900" : "bg-neutral-50"}`}>
                    <div className="flex justify-between">
                      <span className="text-neutral-500">Version</span>
                      <span>1.2.0</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-neutral-500">Node</span>
                      <span>Production</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className={`p-4 text-center border-t ${isDarkMode ? "border-neutral-800" : "border-neutral-200"}`}>
                <p className={`text-[10px] ${isDarkMode ? "text-neutral-600" : "text-neutral-400"}`}>
                  &copy; 2024 LaadleAi. All rights reserved.
                </p>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <main className={`flex-1 flex flex-col relative min-w-0 transition-colors ${isDarkMode ? "bg-[#111]" : "bg-white"}`}>
        {/* Header */}
        <header className={`h-[60px] border-b flex items-center justify-between px-6 shrink-0 transition-colors ${isDarkMode ? "bg-[#111] border-neutral-800" : "bg-white border-neutral-200"}`}>
          <div className="flex items-center gap-4">
            <button 
              onClick={() => setIsSidebarOpen(!isSidebarOpen)} 
              className={`p-2 rounded-md transition-colors ${isDarkMode ? "hover:bg-neutral-800 text-neutral-400" : "hover:bg-neutral-100 text-neutral-600"}`}
              title={isSidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
            >
              {isSidebarOpen ? <PanelLeftClose className="w-5 h-5" /> : <PanelLeftOpen className="w-5 h-5" />}
            </button>
            
            {/* Model Selector Pill */}
            <div 
              onClick={() => setProvider(provider === 'gemini' ? 'mistral' : 'gemini')}
              className={`flex items-center gap-3 border rounded-full px-4 py-2 transition-all cursor-pointer group ${
                isDarkMode ? "border-neutral-800 bg-neutral-900/50 hover:bg-neutral-800" : "border-neutral-200 hover:bg-neutral-50"
              }`}
            >
               <div className={`w-2.5 h-2.5 rounded-full ${provider === 'gemini' ? 'bg-blue-500' : 'bg-emerald-500'}`} />
               <span className={`text-[14px] font-semibold ${isDarkMode ? "text-white" : "text-neutral-800"}`}>
                 {provider === 'gemini' ? 'Laadle Tez' : 'Laadle Smart'}
               </span>
               <ChevronDown className="w-4 h-4 text-neutral-400 group-hover:text-neutral-600 transition-colors" />
            </div>
          </div>
          
          <div className="flex items-center gap-3">
            <button 
              onClick={clearChat}
              className={`px-4 py-2 text-[14px] font-bold rounded-lg border transition-all ${
                isDarkMode 
                  ? "bg-neutral-800 border-neutral-700 text-white hover:bg-neutral-700" 
                  : "bg-white border-neutral-200 text-neutral-800 hover:bg-neutral-50"
              }`}
            >
              New chat
            </button>
            <button 
              onClick={toggleTheme}
              className={`p-2 rounded-lg border transition-all ${
                isDarkMode 
                  ? "bg-neutral-800 border-neutral-700 text-neutral-400 hover:text-white" 
                  : "bg-white border-neutral-200 text-neutral-600 hover:text-black"
              }`}
            >
              {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Chat Area */}
        <div className={`flex-1 overflow-y-auto px-6 py-8 space-y-10 md:px-12 scrollbar-hide ${isDarkMode ? "bg-[#111]" : "bg-white"}`}>
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-xl mx-auto space-y-8 pt-12">
               <motion.div 
                 initial={{ scale: 0.9, opacity: 0 }}
                 animate={{ scale: 1, opacity: 1 }}
                 className={`w-16 h-16 rounded-2xl flex items-center justify-center transition-colors ${isDarkMode ? "bg-neutral-800" : "bg-neutral-50"}`}
               >
                 <Layers className={`w-8 h-8 ${isDarkMode ? "text-white" : "text-neutral-300"}`} />
               </motion.div>
               <div className="space-y-4">
                 <h2 className={`text-3xl font-bold tracking-tight ${isDarkMode ? "text-white" : "text-neutral-800"}`}>Mai kya Laadle Meow...... 🐱</h2>
                 <p className={`text-sm leading-relaxed max-w-sm mx-auto ${isDarkMode ? "text-neutral-400" : "text-neutral-500"}`}>
                   Choose a model and let's start building something great together.
                 </p>
               </div>
               <div className="grid grid-cols-2 gap-4 w-full max-w-md pt-4">
                  <button 
                    onClick={() => setProvider('gemini')} 
                    className={`p-5 border rounded-2xl transition-all text-left group ${
                      provider === 'gemini' 
                        ? (isDarkMode ? 'border-blue-500 bg-blue-500/10' : 'border-blue-400 bg-blue-50') 
                        : (isDarkMode ? 'border-neutral-800 bg-neutral-900/40 hover:border-neutral-700' : 'border-neutral-200 hover:border-neutral-300')
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-2">
                      <div className="w-2 h-2 rounded-full bg-blue-500" />
                      <div className={`text-[15px] font-bold ${isDarkMode ? 'text-white' : 'text-neutral-800'}`}>Laadle Tez</div>
                    </div>
                  </button>
                  <button 
                    onClick={() => setProvider('mistral')} 
                    className={`p-5 border rounded-2xl transition-all text-left group ${
                      provider === 'mistral' 
                        ? (isDarkMode ? 'border-emerald-500 bg-emerald-500/10' : 'border-emerald-400 bg-emerald-50') 
                        : (isDarkMode ? 'border-neutral-800 bg-neutral-900/40 hover:border-neutral-700' : 'border-neutral-200 hover:border-neutral-300')
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-2">
                      <div className="w-2 h-2 rounded-full bg-emerald-500" />
                      <div className={`text-[15px] font-bold ${isDarkMode ? 'text-white' : 'text-neutral-800'}`}>Laadle Smart</div>
                    </div>
                  </button>
               </div>
            </div>
          ) : (
            <div className="max-w-4xl mx-auto space-y-12">
              {messages.map((msg, i) => (
                <motion.div 
                  key={i} 
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className={`flex flex-col gap-3 ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div className={`flex items-start gap-4 ${msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'}`}>
                    <div className={`h-9 w-9 rounded-full flex items-center justify-center shrink-0 border shadow-sm ${
                      msg.role === 'assistant' 
                        ? (msg.provider === 'gemini' ? 'bg-blue-600 border-blue-500' : 'bg-emerald-600 border-emerald-500')
                        : (isDarkMode ? 'bg-neutral-800 border-neutral-700' : 'bg-white border-neutral-300')
                    }`}>
                      {msg.role === 'assistant' ? (
                        <span className="text-white font-bold text-xs">{msg.provider === 'gemini' ? 'G' : 'M'}</span>
                      ) : (
                        <User className={`w-5 h-5 ${isDarkMode ? "text-neutral-400" : "text-neutral-600"}`} />
                      )}
                    </div>

                    <div className={`flex flex-col gap-1.5 ${msg.role === 'user' ? 'items-end text-right' : 'items-start'}`}>
                      {msg.role === 'assistant' && (
                        <div className={`text-[11px] font-bold uppercase tracking-wider mb-0.5 ${isDarkMode ? "text-neutral-500" : "text-neutral-400"}`}>
                          {msg.provider === 'gemini' ? 'Laadle Tez' : 'Laadle Smart'}
                        </div>
                      )}
                      
                      <div className={`p-4 rounded-2xl shadow-sm transition-colors ${
                        msg.role === 'user' 
                          ? (isDarkMode ? 'bg-neutral-800 text-white rounded-tr-none' : 'bg-[#171717] text-white rounded-tr-none') 
                          : (isDarkMode ? 'bg-neutral-900/50 border border-neutral-800 text-neutral-100 rounded-tl-none' : 'bg-[#F2F2F2] text-neutral-800 rounded-tl-none')
                      } max-w-full md:max-w-3xl overflow-hidden`}>
                        <div className={`prose prose-sm max-w-none prose-p:leading-relaxed prose-pre:m-0 prose-pre:bg-[#0d0d0d] prose-pre:rounded-xl prose-pre:p-0 prose-code:before:content-none prose-code:after:content-none ${
                          (isDarkMode || msg.role === 'user') ? 'prose-invert' : ''
                        }`}>
                          <ReactMarkdown
                            remarkPlugins={[remarkGfm]}
                            components={{
                              code({ node, inline, className, children, ...props }: any) {
                                const match = /language-(\w+)/.exec(className || '');
                                return !inline && match ? (
                                  <div className="relative group/code mt-4 mb-4 rounded-xl overflow-hidden border border-white/5">
                                    <div className="flex items-center justify-between px-4 py-2 bg-neutral-900 border-b border-white/10 text-[10px] uppercase tracking-widest font-bold text-white/50">
                                      <span>{match[1]}</span>
                                      <button 
                                        onClick={() => navigator.clipboard.writeText(String(children).replace(/\n$/, ''))}
                                        className="hover:text-white transition-colors"
                                      >
                                        <Copy className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                    <SyntaxHighlighter
                                      style={vscDarkPlus}
                                      language={match[1]}
                                      PreTag="div"
                                      customStyle={{ margin: 0, background: '#0d0d0d', fontSize: '13px', padding: '1.5rem' }}
                                      {...props}
                                    >
                                      {String(children).replace(/\n$/, '')}
                                    </SyntaxHighlighter>
                                  </div>
                                ) : (
                                  <code className={`px-1.5 py-0.5 rounded text-sm font-mono ${
                                    isDarkMode || msg.role === 'user' ? 'bg-neutral-800 text-blue-300' : 'bg-neutral-200 text-blue-600'
                                  }`} {...props}>
                                    {children}
                                  </code>
                                );
                              }
                            }}
                          >
                            {msg.content}
                          </ReactMarkdown>
                        </div>
                      </div>
                    </div>
                  </div>
                </motion.div>
              ))}
              {isLoading && (
                <div className="flex items-start gap-4 animate-pulse">
                  <div className={`h-9 w-9 rounded-full ${isDarkMode ? 'bg-neutral-800' : 'bg-neutral-100'}`} />
                  <div className="flex flex-col gap-2">
                    <div className={`w-24 h-3 rounded ${isDarkMode ? 'bg-neutral-800' : 'bg-neutral-100'}`} />
                    <div className={`p-4 rounded-2xl rounded-tl-none w-20 flex gap-1 ${isDarkMode ? 'bg-neutral-900/50 border border-neutral-800' : 'bg-[#F2F2F2]'}`}>
                      <div className="w-1.5 h-1.5 rounded-full bg-neutral-400 animate-bounce" style={{ animationDelay: '0ms' }} />
                      <div className="w-1.5 h-1.5 rounded-full bg-neutral-400 animate-bounce" style={{ animationDelay: '150ms' }} />
                      <div className="w-1.5 h-1.5 rounded-full bg-neutral-400 animate-bounce" style={{ animationDelay: '300ms' }} />
                    </div>
                  </div>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>
          )}
        </div>

        {/* Input Area */}
        <div className={`p-4 md:px-12 md:pb-10 transition-colors ${isDarkMode ? "bg-[#111]" : "bg-white"}`}>
          <div className="max-w-4xl mx-auto relative group">
            <div className={`flex items-end gap-2 border rounded-2xl p-3 transition-all ${
              isDarkMode 
                ? "bg-[#171717] border-neutral-800 focus-within:border-neutral-600 shadow-2xl shadow-black/20" 
                : "bg-white border-neutral-200 focus-within:border-neutral-300 shadow-sm"
            }`}>
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder="Message LaadleAi..."
                className={`flex-1 bg-transparent border-none focus:ring-0 py-2 px-2 resize-none max-h-48 text-[15px] leading-relaxed transition-colors ${
                  isDarkMode ? "text-white placeholder-neutral-600" : "text-neutral-800 placeholder-neutral-400"
                }`}
                rows={1}
                onInput={(e) => {
                  const target = e.target as HTMLTextAreaElement;
                  target.style.height = 'auto';
                  target.style.height = `${target.scrollHeight}px`;
                }}
              />
              <button
                onClick={handleSend}
                disabled={!input.trim() || isLoading}
                className={`p-2 rounded-xl transition-all shrink-0 ${
                  input.trim() && !isLoading
                    ? (isDarkMode ? "bg-white text-black hover:bg-neutral-200" : "bg-[#171717] text-white hover:bg-black shadow-lg")
                    : (isDarkMode ? "bg-neutral-800 text-neutral-600 cursor-not-allowed" : "bg-neutral-100 text-neutral-300 cursor-not-allowed")
                }`}
              >
                <div className="w-8 h-8 flex items-center justify-center">
                   <ArrowUp className={`w-5 h-5 transition-all ${input.trim() ? "scale-110" : "scale-90"}`} />
                </div>
              </button>
            </div>
            
            <p className={`mt-4 text-center text-[11px] transition-colors ${isDarkMode ? "text-neutral-600" : "text-neutral-400"}`}>
               LaadleAi can make mistakes. Check important info.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
