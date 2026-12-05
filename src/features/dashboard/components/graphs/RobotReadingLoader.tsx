import React, { useEffect, useState } from "react";
import Lottie from "lottie-react";
import thinkingAnimation from "../../../../assets/robot-thinking.json";
import readingAnimation from "../../../../assets/robot-reading.json";
import analyzingAnimation from "../../../../assets/robot-analyzing.json";

interface RobotReadingLoaderProps {
  message?: string;
  compact?: boolean;
}

const ANIMATION_STAGES = [
  { data: thinkingAnimation, subtitle: "Scanning your date range request..." },
  { data: readingAnimation, subtitle: "Reading the enormous dataset..." },
  { data: analyzingAnimation, subtitle: "Analyzing and compiling metrics..." },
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

  const currentStage = ANIMATION_STAGES[stageIdx];

  return (
    <div
      className={`flex flex-col items-center justify-center select-none ${
        compact ? "py-4 px-2 min-h-[160px]" : "py-5 px-4 min-h-[240px]"
      }`}
    >
      <Lottie
        animationData={currentStage.data}
        loop={true}
        style={{ height: compact ? 130 : 185 }}
      />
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
