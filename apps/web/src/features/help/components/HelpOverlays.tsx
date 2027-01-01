import { createPortal } from 'react-dom';
import { useHelp } from '../help-context';
import { GuidedTour } from './GuidedTour';
import { HelpCenter } from './HelpCenter';
import '../help.css';

/**
 * Mounts the help system's floating UI inside an app shell: the guided-tour
 * spotlight overlay and the Help Center panel. Render once per shell
 * (management layout, POS workspace, platform console) — the components
 * read shared state from HelpProvider, so only one instance is ever active.
 *
 * Both surfaces are portaled to `document.body`: `position: fixed` must not
 * be trapped by a transformed/filtered ancestor, and the panel must always
 * paint above page chrome (demo banner, sticky topbars, dialogs) instead of
 * partially overlapping unrelated content.
 */
export function HelpOverlays() {
  const { helpCenterOpen, closeHelpCenter } = useHelp();
  return createPortal(
    <>
      <GuidedTour />
      {helpCenterOpen ? (
        <>
          <div className="help-center__scrim" onClick={closeHelpCenter} aria-hidden="true" />
          <HelpCenter />
        </>
      ) : null}
    </>,
    document.body,
  );
}
