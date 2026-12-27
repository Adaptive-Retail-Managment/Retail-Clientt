import { useHelp } from '../help-context';
import { GuidedTour } from './GuidedTour';
import { HelpCenter } from './HelpCenter';

/**
 * Mounts the help system's floating UI inside an app shell: the guided-tour
 * spotlight overlay and the Help Center side panel. Render once per shell
 * (management layout, POS workspace, platform console) — the components
 * read shared state from HelpProvider, so only one instance is ever active.
 */
export function HelpOverlays() {
  const { helpCenterOpen, closeHelpCenter } = useHelp();
  return (
    <>
      <GuidedTour />
      {helpCenterOpen ? (
        <>
          <div
            className="help-center__scrim"
            onClick={closeHelpCenter}
            aria-hidden="true"
          />
          <HelpCenter />
        </>
      ) : null}
    </>
  );
}
