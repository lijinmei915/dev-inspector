import type { ReactNode } from 'react';
import type { DevInspectorTokenConfig } from '../config';
import type { SpaceVariant } from '../style-values';
import { SpaceCard } from '../components/InspectorControls';

export type SpaceSectionProps = {
  renderReset: ReactNode;
  spaceSteps: DevInspectorTokenConfig['spaceSteps'];
  activePaddingValue: string;
  activeMarginValue: string;
  activeGapValue: string;
  showElementGapControl: boolean;
  shouldUseCustomSpaceControls: (variant: SpaceVariant, value: string) => boolean;
  onCustomChange: (variant: SpaceVariant, custom: boolean) => void;
  onChangeSpace: (variant: SpaceVariant, value: string) => void;
};

export function SpaceSection({
  renderReset,
  spaceSteps,
  activePaddingValue,
  activeMarginValue,
  activeGapValue,
  showElementGapControl,
  shouldUseCustomSpaceControls,
  onCustomChange,
  onChangeSpace,
}: SpaceSectionProps) {
  return (
    <div className="di-section di-space-section">
      <div className="di-section-title-row di-section-title-row--action">
        <div className="di-section-title">间距</div>
        {renderReset}
      </div>
      <div className="di-space-row">
        <SpaceCard
          title="内边距"
          variant="padding"
          value={activePaddingValue}
          spaceSteps={spaceSteps}
          custom={shouldUseCustomSpaceControls('padding', activePaddingValue)}
          onCustomChange={v => onCustomChange('padding', v)}
          onChange={v => onChangeSpace('padding', v)}
        />
        <SpaceCard
          title="外边距"
          variant="margin"
          value={activeMarginValue}
          spaceSteps={spaceSteps}
          custom={shouldUseCustomSpaceControls('margin', activeMarginValue)}
          onCustomChange={v => onCustomChange('margin', v)}
          onChange={v => onChangeSpace('margin', v)}
        />
        {showElementGapControl && (
          <SpaceCard
            title="元素间距"
            variant="gap"
            value={activeGapValue}
            spaceSteps={spaceSteps}
            custom={shouldUseCustomSpaceControls('gap', activeGapValue)}
            onCustomChange={v => onCustomChange('gap', v)}
            onChange={v => onChangeSpace('gap', v)}
          />
        )}
      </div>
    </div>
  );
}
