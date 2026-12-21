import React, { useState } from 'react';
import { Message } from '../types';
import { motion } from 'motion/react';
import { Copy, Check } from 'lucide-react';
import { ChatVisualization } from './ChatVisualization';
import { formatChatMessage, handleAccountGroupViewClick } from '../../../utils/format';

interface ChatMessageProps {
  message: Message;
}

export const ChatMessage = React.memo(({ message }: ChatMessageProps) => {
  const isAssistant = message.role === 'assistant';
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.content || '');
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      className={`flex ${isAssistant ? 'justify-start' : 'justify-end'} mb-3`}
    >
      <div
        className={`
          max-w-[90%] px-4 py-2.5 rounded-2xl text-sm leading-relaxed shadow-sm
          ${isAssistant
            ? 'bg-[var(--surface)] border border-[var(--border)] text-slate-800 rounded-tl-none'
            : 'bg-[var(--accent)] text-white rounded-tr-none shadow-lg shadow-[var(--accent)]/10'}
        `}
      >
        <div
          onClick={isAssistant ? handleAccountGroupViewClick : undefined}
          className="prose-chat break-words"
          dangerouslySetInnerHTML={{ __html: formatChatMessage(message.content, isAssistant) }}
        />

        {isAssistant && message.visualizations && message.visualizations.length > 0 && (
          <div className="mt-4 space-y-4 w-full overflow-x-auto">
            {message.visualizations.map((viz, idx) => (
              <ChatVisualization key={idx} visualization={viz} />
            ))}
          </div>
        )}

        <div
          className={`
            flex items-center justify-between gap-2 text-[9px] font-mono font-bold uppercase tracking-widest mt-1
            ${isAssistant ? 'text-slate-800' : 'text-white/80'}
          `}
        >
          <span>{message.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true })}</span>
          {!isAssistant && (
            <button
              type="button"
              onClick={handleCopy}
              title={copied ? 'Copied!' : 'Copy query'}
              aria-label="Copy query"
              className="inline-flex items-center gap-1 text-white/80 hover:text-white transition-colors cursor-pointer bg-transparent border-none p-0"
            >
              {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
            </button>
          )}
        </div>
      </div>
    </motion.div>
  );
});

ChatMessage.displayName = 'ChatMessage';

