import { useEffect, useRef, useState } from 'react';
import { Form } from 'antd';

import { MobileMaskControls } from '@/lib/xray/forms/transport/MaskFormControls';
import type { FinalMaskSection } from '@/lib/xray/forms/transport/FinalMaskForm';
import { FinalMaskForm } from '@/lib/xray/forms/transport';
import type { FinalMaskStreamSettings } from '@/schemas/protocols/stream/finalmask';

interface FinalMaskFieldProps {
  value?: FinalMaskStreamSettings;
  onChange?: (next: FinalMaskStreamSettings) => void;
  network: string;
  protocol: string;
  showAll?: boolean;
  side?: 'server' | 'client';
  section?: FinalMaskSection | 'none';
}

const EMPTY: FinalMaskStreamSettings = { tcp: [], udp: [] };

export default function FinalMaskField({
  value,
  onChange,
  network,
  protocol,
  showAll,
  side,
  section,
}: FinalMaskFieldProps) {
  const [form] = Form.useForm();
  const [initial] = useState(() => value ?? EMPTY);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });
  const lastEmitted = useRef(JSON.stringify(initial));

  // The mobile editor shows one section at a time, so include values from
  // the other sections when reflecting the draft back to the inbound form.
  const finalmask = Form.useWatch('finalmask', { form, preserve: Boolean(section) }) as FinalMaskStreamSettings | undefined;

  useEffect(() => {
    if (finalmask === undefined) return;
    const serialized = JSON.stringify(finalmask);
    if (serialized === lastEmitted.current) return;
    lastEmitted.current = serialized;
    onChangeRef.current?.(finalmask);
  }, [finalmask]);

  useEffect(() => {
    if (!section) return;
    const next = value ?? EMPTY;
    const serialized = JSON.stringify(next);
    if (serialized === lastEmitted.current) return;
    lastEmitted.current = serialized;
    form.setFieldValue('finalmask', next);
  }, [form, section, value]);

  return (
    <Form
      form={form}
      component={false}
      colon={false}
      labelCol={{ sm: { span: 8 } }}
      wrapperCol={{ sm: { span: 14 } }}
      layout={section ? 'vertical' : undefined}
      labelWrap
      initialValues={{ finalmask: initial }}
    >
      <MobileMaskControls value={Boolean(section)}>
        <FinalMaskForm
          name="finalmask"
          network={network}
          protocol={protocol}
          form={form}
          showAll={showAll}
          side={side}
          section={section}
        />
      </MobileMaskControls>
    </Form>
  );
}
