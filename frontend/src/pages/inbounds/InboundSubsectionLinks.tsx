import { useState, type ReactNode } from 'react';
import { RightOutlined } from '@ant-design/icons';

import MobilePanelSurface from '@/components/MobilePanelSurface';

interface InboundSubsection {
  key: string;
  label: ReactNode;
  children: ReactNode;
}

export default function InboundSubsectionLinks({
  sections,
  formFields = false,
}: {
  sections: InboundSubsection[];
  formFields?: boolean;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const opened = sections.find(({ key }) => key === selected);
  return (
    <>
      <div className="vela-inbound-settings-directory vela-inbound-subsection-links">
        {sections.map(({ key, label }) => (
          <button key={key} type="button" onClick={() => setSelected(key)}>
            {label}
            <RightOutlined aria-hidden />
          </button>
        ))}
      </div>
      {opened && (
        <MobilePanelSurface
          mode="screen"
          nestedPage
          className="vela-inbound-subsection"
          title={opened.label}
          onClose={() => setSelected(null)}
        >
          {formFields ? (
            <div className="vela-inbound-app-fields">{opened.children}</div>
          ) : opened.children}
        </MobilePanelSurface>
      )}
    </>
  );
}
