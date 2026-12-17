import { useState, useCallback, useRef, useEffect } from 'react';
import { Message } from '../types';
import { connectorService } from '@/src/services/connector.service';
import { chatHistoryService } from '@/src/services/chatHistory.service';
import { useAuthContext } from '@/src/context/AuthContext';

export type ChatMode = 'landing' | 'workflow' | 'chat';

interface PendingChatEntry {
  scopeId: string;
  userMessage: Message;
  processingSteps: string[];
}

export interface OptimisticNewChat {
  scopeId: string;
  sessionId?: string;
  querySessionName: string;
  resolvedVisit?: string;
}

const pendingChats = new Map<string, PendingChatEntry>();
const completedTurnsCache = new Map<string, any[]>();
const defaultSuggestionsCache = new Map<string, string[]>();
const pendingListeners = new Set<() => void>();
const optimisticNewChats = new Map<string, OptimisticNewChat>();

const notifyPendingListeners = () => {
  pendingListeners.forEach((cb) => {
    try { cb(); } catch {}
  });
};

export const getPendingChatScopes = (): Set<string> => new Set(pendingChats.keys());

export const getOptimisticNewChats = (): OptimisticNewChat[] =>
  Array.from(optimisticNewChats.values()).reverse();

export const subscribePendingChats = (cb: () => void): (() => void) => {
  pendingListeners.add(cb);
  return () => {
    pendingListeners.delete(cb);
  };
};

const getCurrentChatScopeId = (): string => {
  const optScope = localStorage.getItem('active_optimistic_scope');
  if (optScope) return optScope;
  const storedSessionName = localStorage.getItem('selected_query_session_name') || '';
  const isDefaultChat =
    localStorage.getItem('is_default_chat') === 'true' ||
    storedSessionName.trim().toLowerCase().startsWith('default');
  if (isDefaultChat) return 'default';
  return localStorage.getItem('current_visit_number') || 'blank_new';
};

export const useChat = (initialMode: ChatMode = 'landing', initialMessage?: string, sessionId?: string, onNewSessionCreated?: () => void, chatKey?: number) => {
  const { userId } = useAuthContext();
  const [mode, setMode] = useState<ChatMode>(initialMode);
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [processingSteps, setProcessingSteps] = useState<string[]>([]);
  const [followUpQuestions, setFollowUpQuestions] = useState<string[]>([]);
  const [followUpHistory, setFollowUpHistory] = useState<string[][]>([]);
  const [defaultSuggestions, setDefaultSuggestions] = useState<string[]>(() => {
    const sid = sessionId || localStorage.getItem('DAgent_session_id') || '';
    return sid ? (defaultSuggestionsCache.get(sid) || []) : [];
  });
  const followUpQuestionsRef = useRef<string[]>([]);
  followUpQuestionsRef.current = followUpQuestions;
  const [isFetchingSuggestions, setIsFetchingSuggestions] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const activeChatKeyRef = useRef<number | undefined>(chatKey);

  useEffect(() => {
    activeChatKeyRef.current = chatKey;
    const scope = getCurrentChatScopeId();
    const pending = pendingChats.get(scope);
    if (pending) {
      setIsLoading(true);
      setProcessingSteps([...pending.processingSteps]);
    } else {
      setIsLoading(false);
      setProcessingSteps([]);
      setFollowUpHistory([]);
      setFollowUpQuestions([]);
      followUpQuestionsRef.current = [];
    }
    setIsFetchingSuggestions(false);
  }, [chatKey]);

  const scrollToBottom = useCallback(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, mode, processingSteps, scrollToBottom]);

  const startWorkflow = useCallback(() => {
    setMode('workflow');
  }, []);

  const startChat = useCallback(() => {
    setMode('chat');
    setMessages([]);
  }, []);

  const completeWorkflow = useCallback(() => {
    startChat();
  }, [startChat]);

  const sendMessage = useCallback(async (content: string) => {
    const requestChatKey = activeChatKeyRef.current;
    const storedNamePre = localStorage.getItem('selected_query_session_name') || '';
    const isDefaultPre =
      localStorage.getItem('is_default_chat') === 'true' ||
      storedNamePre.trim().toLowerCase().startsWith('default');
    const preVisitNo = localStorage.getItem('current_visit_number');
    const isBrandNew = isDefaultPre || !preVisitNo;
    const requestScope = isBrandNew
      ? `new_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
      : preVisitNo;

    const userMessage: Message = {
      id: Date.now().toString(),
      role: 'user',
      content,
      timestamp: new Date(),
    };

    pendingChats.set(requestScope, {
      scopeId: requestScope,
      userMessage,
      processingSteps: ['Thinking...'],
    });
    if (isBrandNew) {
      optimisticNewChats.set(requestScope, {
        scopeId: requestScope,
        sessionId: sessionId || localStorage.getItem('DAgent_session_id') || undefined,
        querySessionName: content,
      });
      localStorage.setItem('active_optimistic_scope', requestScope);
      localStorage.setItem('selected_query_session_name', content);
      localStorage.removeItem('is_default_chat');
      localStorage.removeItem('current_visit_number');
      localStorage.removeItem('current_chat_id');
      window.dispatchEvent(new Event('storage'));
    }
    notifyPendingListeners();

    // We will update messages below based on branching
    setIsLoading(true);
    if (followUpQuestionsRef.current.length > 0) {
      const prevQuestions = [...followUpQuestionsRef.current];
      setFollowUpHistory((h) => [...h, prevQuestions]);
    }
    setFollowUpQuestions([]);
    setProcessingSteps(['Thinking...']);

    let wasViewingOnFinish = false;

    try {
      const chatSessionId = sessionId || localStorage.getItem('DAgent_session_id');

      // Check if we are currently in the read-only default chat
      const isDefaultChat = isDefaultPre;
      let currentVisitNumber = localStorage.getItem('current_visit_number');
      let currentChatId = localStorage.getItem('current_chat_id');

      if (isBrandNew) {
        // We branch out into a NEW chat session based on this query.
        localStorage.removeItem('current_visit_number');
        localStorage.removeItem('current_chat_id');
        localStorage.removeItem('is_default_chat');
        currentVisitNumber = null;
        currentChatId = null;
        
        // Clear the UI messages to create a fresh chat view
        setMessages([userMessage]);
      } else {
        setMessages((prev) => [...prev, userMessage]);
      }

      const handleStatus = (stepMessage: string) => {
        const entry = pendingChats.get(requestScope);
        if (entry) {
          const steps = entry.processingSteps;
          if (steps.length === 0 || steps[steps.length - 1] !== stepMessage) {
            entry.processingSteps = [...steps, stepMessage];
          }
        }
        if (getCurrentChatScopeId() !== requestScope) return;
        setProcessingSteps((prev) => {
          if (prev.length > 0 && prev[prev.length - 1] === stepMessage) {
            return prev;
          }
          return [...prev, stepMessage];
        });
      };

      const isDefault = isDefaultChat || currentVisitNumber === '1' || localStorage.getItem('is_default_chat') === 'true';

      const response: any = await connectorService.sendSessionChat(
        {
          session_id: chatSessionId,
          question: content,
          user_id: userId,
          ...((!isDefault && currentVisitNumber)
            ? { visit_number: parseInt(currentVisitNumber, 10) }
            : { is_new_query: true }),
          ...((!isDefault && currentChatId) ? { chat_id: currentChatId } : {})
        },
        handleStatus
      );

      pendingChats.delete(requestScope);
      notifyPendingListeners();

      const isStillSameChat = getCurrentChatScopeId() === requestScope;
      if (!isStillSameChat) {
        const resolvedVisit = response?.visit_number ? String(response.visit_number) : '';
        if (resolvedVisit) {
          const answerTextBg = response?.answer || '';
          const followUpsBg: string[] = response?.follow_up_questions || response?.suggested_questions || [];
          let visDataBg = response?.visualizations || [];
          if (visDataBg.length === 0 && response?.chart_data) visDataBg = [response.chart_data];
          const bgTurn = {
            question: content,
            answer: answerTextBg,
            visualizations: visDataBg,
            follow_up_questions: followUpsBg,
            created_at: new Date().toISOString(),
          };
          const existing = completedTurnsCache.get(resolvedVisit) || [];
          completedTurnsCache.set(resolvedVisit, [...existing, bgTurn]);
          if (isBrandNew) {
            const opt = optimisticNewChats.get(requestScope);
            if (opt) opt.resolvedVisit = resolvedVisit;
          }
        }
        if (onNewSessionCreated) {
          setTimeout(() => {
            onNewSessionCreated();
            if (isBrandNew) {
              setTimeout(() => {
                optimisticNewChats.delete(requestScope);
                notifyPendingListeners();
              }, 800);
            }
          }, 500);
        } else if (isBrandNew) {
          optimisticNewChats.delete(requestScope);
          notifyPendingListeners();
        }
        return;
      }

      wasViewingOnFinish = true;

      if (isBrandNew && localStorage.getItem('active_optimistic_scope') === requestScope) {
        localStorage.removeItem('active_optimistic_scope');
      }

      if (response?.visit_number) {
        localStorage.setItem('current_visit_number', response.visit_number.toString());
      }
      if (response?.chat_id) {
        localStorage.setItem('current_chat_id', response.chat_id);
      }

      const answerText = response?.answer || '';
      const followUps: string[] = response?.follow_up_questions || response?.suggested_questions || [];
      
      let visData = response?.visualizations || [];
      if (visData.length === 0 && response?.chart_data) {
        visData = [response.chart_data];
      }
      
      visData = visData.map((viz: any) => {
        if (viz.chart_type && viz.labels && viz.datasets) {
          const rechartsData = viz.labels.map((label: string, index: number) => {
            const dataPoint: any = { label };
            viz.datasets.forEach((dataset: any) => {
              dataPoint[dataset.label] = dataset.data[index];
            });
            return dataPoint;
          });
          
          let rechartsType = 'bar_chart';
          if (viz.chart_type === 'pie') rechartsType = 'pie_chart';
          if (viz.chart_type === 'line') rechartsType = 'line_chart';
          
          return {
            type: rechartsType,
            title: viz.title || '',
            data: rechartsData,
            xKey: 'label',
            yKey: viz.datasets[0]?.label || 'value'
          };
        }
        return viz;
      });

      const assistantMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: answerText,
        timestamp: new Date(),
        visualizations: visData
      };

      setMessages((prev) => [...prev, assistantMessage]);
      setFollowUpQuestions(followUps);

      // Dispatch event to update dashboard metrics
      window.dispatchEvent(new CustomEvent('chat-metrics-update', {
        detail: { question: content, answer: answerText }
      }));

      const currentHistoryStr = localStorage.getItem('selected_query_session');
      let updatedHistory: any[] = [];
      try {
        updatedHistory = currentHistoryStr ? JSON.parse(currentHistoryStr) : [];
      } catch (e) {
        updatedHistory = [];
      }

      const turnItem = {
        question: content,
        answer: answerText,
        visualizations: visData,
        follow_up_questions: followUps,
        created_at: new Date().toISOString()
      };

      if (isDefaultChat || !currentVisitNumber) {
        // Update localStorage with the new session's data so the UI
        // (header + sidebar) reflects the newly created query session
        // instead of staying stuck on the old default or a blank unselected state.
        localStorage.removeItem('is_default_chat');
        updatedHistory = [turnItem];
        localStorage.setItem('selected_query_session_name', response?.query_session_name || content);
        window.dispatchEvent(new Event('storage'));
      } else {
        updatedHistory.push(turnItem);
      }
      localStorage.setItem('selected_query_session', JSON.stringify(updatedHistory));
      if (onNewSessionCreated) {
        // Trigger sidebar refresh so both new sessions and follow-up turns stay synced in sidebar history
        setTimeout(() => {
          onNewSessionCreated();
          if (isBrandNew) {
            setTimeout(() => {
              optimisticNewChats.delete(requestScope);
              notifyPendingListeners();
            }, 800);
          }
        }, 500);
      } else if (isBrandNew) {
        optimisticNewChats.delete(requestScope);
        notifyPendingListeners();
      }
    } catch (error: any) {
      console.error('Session Chat Error:', error);
      wasViewingOnFinish = getCurrentChatScopeId() === requestScope;
      pendingChats.delete(requestScope);
      if (isBrandNew) {
        optimisticNewChats.delete(requestScope);
        if (localStorage.getItem('active_optimistic_scope') === requestScope) {
          localStorage.removeItem('active_optimistic_scope');
        }
      }
      notifyPendingListeners();
      if (!wasViewingOnFinish) return;

      const errorMsg = error?.response?.data?.message || 'Sorry, something went wrong while processing your request.';
      
      const errorMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: errorMsg,
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, errorMessage]);
    } finally {
      if (pendingChats.has(requestScope)) {
        pendingChats.delete(requestScope);
        notifyPendingListeners();
      }
      if (wasViewingOnFinish || getCurrentChatScopeId() === requestScope) {
        setIsLoading(false);
        setProcessingSteps([]);
      }
    }
  }, [sessionId]);

  const fetchChatHistory = useCallback(async () => {
    try {
      const storedSession = localStorage.getItem('selected_query_session');
      const storedSessionName = localStorage.getItem('selected_query_session_name') || '';
      const isDefault = localStorage.getItem('is_default_chat') === 'true' ||
                        storedSessionName.trim().toLowerCase().startsWith('default');

      const scope = getCurrentChatScopeId();
      if (storedSession) {
        const querySessionHistory = JSON.parse(storedSession);
        if (scope !== 'new' && completedTurnsCache.has(scope)) {
          const cachedTurns = completedTurnsCache.get(scope) || [];
          let merged = false;
          for (const bg of cachedTurns) {
            const exists = querySessionHistory.some((t: any) => t.question === bg.question && t.answer === bg.answer);
            if (!exists) {
              querySessionHistory.push(bg);
              merged = true;
            }
          }
          if (merged) {
            localStorage.setItem('selected_query_session', JSON.stringify(querySessionHistory));
          }
          completedTurnsCache.delete(scope);
        }

        const historyMessages: Message[] = [];
        querySessionHistory.forEach((item: any, idx: number) => {
          const isSystemQuestion = item.question.startsWith('default_') || item.question === 'Updated Analysis from newly uploaded files' || item.question === 'Context Update';

          if (isDefault) {
            // In default chat view, only show the initial workspace analysis report (turn 0),
            // never subsequent conversational queries
            if (isSystemQuestion) {
              let assistantContent = item.answer;
              try {
                const parsed = JSON.parse(item.answer);
                if (parsed && typeof parsed === 'object') {
                  const extracted = parsed.report || parsed.description || parsed.report_content;
                  if (extracted) {
                    assistantContent = typeof extracted === 'string' ? extracted : JSON.stringify(extracted);
                  }
                }
              } catch (e) {
                // Not JSON, use as is
              }

              let visData = item.visualizations || [];
              visData = visData.map((viz: any) => {
                if (viz.chart_type && viz.labels && viz.datasets) {
                  const rechartsData = viz.labels.map((label: string, index: number) => {
                    const dataPoint: any = { label };
                    viz.datasets.forEach((dataset: any) => {
                      dataPoint[dataset.label] = dataset.data[index];
                    });
                    return dataPoint;
                  });
                  
                  let rechartsType = 'bar_chart';
                  if (viz.chart_type === 'pie') rechartsType = 'pie_chart';
                  if (viz.chart_type === 'line') rechartsType = 'line_chart';
                  
                  return {
                    type: rechartsType,
                    title: viz.title || '',
                    data: rechartsData,
                    xKey: 'label',
                    yKey: viz.datasets[0]?.label || 'value'
                  };
                }
                return viz;
              });

              historyMessages.push({
                id: `assistant-${idx}`,
                role: 'assistant',
                content: assistantContent,
                timestamp: item.timestamp ? new Date(item.timestamp) : (item.created_at ? new Date(item.created_at) : new Date()),
                visualizations: visData
              });
            }
            return;
          }

          // In regular chat sessions, skip the system summary report
          if (isSystemQuestion) {
            return;
          }

          historyMessages.push({
            id: `user-${idx}`,
            role: 'user',
            content: item.question,
            timestamp: item.timestamp ? new Date(item.timestamp) : (item.created_at ? new Date(item.created_at) : new Date())
          });

          let assistantContent = item.answer;
          try {
            const parsed = JSON.parse(item.answer);
            if (parsed && typeof parsed === 'object') {
              const extracted = parsed.report || parsed.description || parsed.report_content;
              if (extracted) {
                assistantContent = typeof extracted === 'string' ? extracted : JSON.stringify(extracted);
              }
            }
          } catch (e) {
            // Not JSON, use as is
          }

          let visData = item.visualizations || [];
          visData = visData.map((viz: any) => {
            if (viz.chart_type && viz.labels && viz.datasets) {
              const rechartsData = viz.labels.map((label: string, index: number) => {
                const dataPoint: any = { label };
                viz.datasets.forEach((dataset: any) => {
                  dataPoint[dataset.label] = dataset.data[index];
                });
                return dataPoint;
              });
              
              let rechartsType = 'bar_chart';
              if (viz.chart_type === 'pie') rechartsType = 'pie_chart';
              if (viz.chart_type === 'line') rechartsType = 'line_chart';
              
              return {
                type: rechartsType,
                title: viz.title || '',
                data: rechartsData,
                xKey: 'label',
                yKey: viz.datasets[0]?.label || 'value'
              };
            }
            return viz;
          });

          historyMessages.push({
            id: `assistant-${idx}`,
            role: 'assistant',
            content: assistantContent,
            timestamp: item.timestamp ? new Date(item.timestamp) : (item.created_at ? new Date(item.created_at) : new Date()),
            visualizations: visData
          });
        });

        let hasFollowUps = false;
        if (querySessionHistory.length > 0) {
          const historySets: string[][] = querySessionHistory
            .map((item: any) =>
              Array.isArray(item?.follow_up_questions) ? item.follow_up_questions : []
            )
            .filter((arr: string[]) => arr.length > 0);
          if (historySets.length > 0) {
            setFollowUpQuestions(historySets[historySets.length - 1]);
            setFollowUpHistory(historySets.slice(0, -1));
            hasFollowUps = true;
          } else {
            setFollowUpHistory([]);
          }
        } else {
          setFollowUpHistory([]);
        }

        const pendingForScope = pendingChats.get(scope);
        if (pendingForScope) {
          const lastMsg = historyMessages[historyMessages.length - 1];
          if (!lastMsg || lastMsg.role !== 'user' || lastMsg.content !== pendingForScope.userMessage.content) {
            historyMessages.push(pendingForScope.userMessage);
          }
        }

        if (historyMessages.length > 0) {
          setMessages(historyMessages);
          return { hasHistory: true, hasFollowUps };
        }
        
        setMessages([]);
        return { hasHistory: false, hasFollowUps };
      }
      const pendingNew = pendingChats.get(scope);
      if (pendingNew) {
        setMessages([pendingNew.userMessage]);
        setFollowUpQuestions([]);
        return { hasHistory: true, hasFollowUps: false };
      }
      setMessages([]);
      setFollowUpQuestions([]);
      setFollowUpHistory([]);
      return { hasHistory: false, hasFollowUps: false };
    } catch (error) {
      console.error('Failed to parse selected chat history:', error);
      setMessages([]);
      setFollowUpQuestions([]);
      setFollowUpHistory([]);
      return { hasHistory: false, hasFollowUps: false };
    }
  }, []);

  const fetchSuggestedQuestions = useCallback(async () => {
    const requestChatKey = activeChatKeyRef.current;
    try {
      const chatSessionId = sessionId || localStorage.getItem('DAgent_session_id');
      if (!chatSessionId) return;

      setIsFetchingSuggestions(true);
      const response: any = await connectorService.sendSessionChat({
        session_id: chatSessionId,
        question: "",
        user_id: userId
      });

      if (activeChatKeyRef.current !== requestChatKey) return;
      const followUps: string[] = response?.follow_up_questions || response?.suggested_questions || [];
      if (followUps.length > 0) {
        defaultSuggestionsCache.set(chatSessionId, followUps);
        setDefaultSuggestions(followUps);
      }
      setFollowUpQuestions(followUps);
    } catch (error) {
      console.error('Failed to fetch suggested questions:', error);
    } finally {
      if (activeChatKeyRef.current === requestChatKey) {
        setIsFetchingSuggestions(false);
      }
    }
  }, [sessionId, userId]);

  useEffect(() => {
    if (mode === 'chat') {
      const chatSessionId = sessionId || localStorage.getItem('DAgent_session_id') || '';
      const cachedDefaults = chatSessionId ? defaultSuggestionsCache.get(chatSessionId) : undefined;
      if (cachedDefaults && cachedDefaults.length > 0) {
        setDefaultSuggestions(cachedDefaults);
      } else if (chatSessionId) {
        // Fetch default suggestions once in background so Back/Reset works even in old chats
        connectorService.sendSessionChat({
          session_id: chatSessionId,
          question: "",
          user_id: userId
        }).then((resp: any) => {
          const defs: string[] = resp?.follow_up_questions || resp?.suggested_questions || [];
          if (defs.length > 0) {
            defaultSuggestionsCache.set(chatSessionId, defs);
            setDefaultSuggestions(defs);
          }
        }).catch(() => {});
      }

      fetchChatHistory().then((result) => {
        // Fetch suggestions if there are no existing follow-ups
        if (!result.hasFollowUps) {
          fetchSuggestedQuestions();
        }
      });
    }
  }, [mode, fetchChatHistory, fetchSuggestedQuestions, chatKey, sessionId, userId]);

  return {
    messages,
    sendMessage,
    isLoading,
    processingSteps,
    scrollRef,
    mode,
    completeWorkflow,
    startChat,
    startWorkflow,
    followUpQuestions,
    followUpHistory,
    defaultSuggestions,
    fetchSuggestedQuestions,
    isFetchingSuggestions
  };
};
