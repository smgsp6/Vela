import { Tag, Tooltip } from 'antd';

import TrafficAmount from '@/components/utility/TrafficAmount';

import { SizeFormatter } from '@/utils';
import { SPEED_TAG_CLASS_NAME, SPEED_TAG_STYLE } from '@/components/utility/speedTagStyle';

import type { InboundSpeedEntry } from './types';

// True when an inbound has live throughput worth showing.
export function isActiveSpeed(speed?: InboundSpeedEntry): speed is InboundSpeedEntry {
  return !!speed && (speed.up > 0 || speed.down > 0);
}

interface InboundSpeedTagProps {
  speed: InboundSpeedEntry;
  withTooltip?: boolean;
  tableCell?: boolean;
}

// Live rates with an optional stacked breakdown tooltip.
export function InboundSpeedTag({
  speed,
  withTooltip = false,
  tableCell = false,
}: InboundSpeedTagProps) {
  const tag = (
    <Tag
      className={tableCell ? SPEED_TAG_CLASS_NAME : undefined}
      style={tableCell ? SPEED_TAG_STYLE : undefined}
    >
      <TrafficAmount direction="download">{SizeFormatter.speedFormat(speed.down)}</TrafficAmount>
      {' / '}
      <TrafficAmount direction="upload">{SizeFormatter.speedFormat(speed.up)}</TrafficAmount>
    </Tag>
  );
  if (!withTooltip) return tag;
  return (
    <Tooltip
      title={
        <div>
          <div>
            <TrafficAmount direction="download">
              {SizeFormatter.speedFormat(speed.down)}
            </TrafficAmount>
          </div>
          <div>
            <TrafficAmount direction="upload">{SizeFormatter.speedFormat(speed.up)}</TrafficAmount>
          </div>
        </div>
      }
    >
      {tag}
    </Tooltip>
  );
}
