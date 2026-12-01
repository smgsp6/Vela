import PanelBackLink from './PanelBackLink';

export default function MorePageHeading({ title }: { title: string }) {
  return (
    <header className="vela-settings-header vela-more-destination">
      <PanelBackLink to="/more" />
      <h1 className="vela-settings-title">{title}</h1>
    </header>
  );
}
