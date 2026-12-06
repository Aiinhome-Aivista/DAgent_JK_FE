import React, { useEffect, useState } from "react";
import Lottie from "lottie-react";
import thinkingAnimation from "../../../../assets/robot-thinking.json";
import chatbotAnimation from "../../../../assets/Robot - Modern cute chatbot.json";
import readingAnimation from "../../../../assets/robot-reading.json";

interface RobotReadingLoaderProps {
  message?: string;
  compact?: boolean;
}

const ANIMATION_STAGES = [
  { data: thinkingAnimation, subtitle: "Scanning your date range request..." },
  { data: chatbotAnimation, subtitle: "Reading the enormous dataset..." },
  { data: readingAnimation, subtitle: "Analyzing and compiling metrics..." },
];

export const RobotReadingLoader: React.FC<RobotReadingLoaderProps> = ({
  message = "Analyzing Your Data...",
  compact = false,
}) => {
  const [stageIdx, setStageIdx] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setStageIdx((prev) => (prev + 1) % ANIMATION_STAGES.length);
    }, 3500);
    return () => clearInterval(timer);
  }, []);

  const animHeight = compact ? 130 : 185;
  const currentStage = ANIMATION_STAGES[stageIdx];

  return (
    <div
      className={`flex flex-col items-center justify-center select-none ${
        compact ? "py-4 px-2 min-h-[160px]" : "py-5 px-4 min-h-[240px]"
      }`}
    >
      {/* Pre-mount all 3 Lottie animations and crossfade opacity so switching stages never causes a white flash */}
      <div
        className="relative flex items-center justify-center w-[220px]"
        style={{ height: animHeight }}
      >
        {ANIMATION_STAGES.map((stage, idx) => (
          <div
            key={idx}
            className={`absolute inset-0 flex items-center justify-center transition-opacity duration-300 ${
              idx === stageIdx ? "opacity-100" : "opacity-0 pointer-events-none"
            }`}
          >
            <Lottie
              animationData={stage.data}
              loop={true}
              style={{ height: animHeight, width: 220 }}
            />
          </div>
        ))}
      </div>

      <h3 className="text-xs sm:text-sm font-bold text-indigo-700 mt-1 text-center">
        {message}
      </h3>
      <p className="text-[11px] text-slate-400 mt-0.5 text-center">
        {currentStage.subtitle}
      </p>
    </div>
  );
};

export default RobotReadingLoader;
