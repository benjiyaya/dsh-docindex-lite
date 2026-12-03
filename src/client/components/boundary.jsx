/**
 * Crash containment for the page.
 *
 * A component that throws inside a slot entry blanks that entry, and the shell's
 * own message is aimed at whoever is reading the console rather than at the user
 * standing in front of the panel. This keeps the failure inside the page, names
 * the operation that tripped, and offers a way back.
 */
import { Component, createElement as h } from 'react';

export class Boundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    if (this.state.error === null) return this.props.children;
    const detail = String(this.state.error?.message ?? this.state.error ?? '');
    return h(
      'div',
      { className: 'di-root' },
      h(
        'div',
        { className: 'di-center', style: { flex: 1 } },
        h(
          'div',
          { style: { maxWidth: '58ch', textAlign: 'left' } },
          h('p', { className: 'di-empty-title' }, 'The DocIndex page stopped'),
          h('p', { className: 'di-empty-body', style: { textAlign: 'left' } }, detail),
          h(
            'div',
            { style: { display: 'flex', gap: 8, marginTop: 14 } },
            h(
              'button',
              {
                className: 'di-btn',
                onClick: () => this.setState({ error: null }),
              },
              'Try again',
            ),
            h(
              'button',
              {
                className: 'di-btn',
                'data-kind': 'ghost',
                onClick: () => navigator.clipboard?.writeText(detail || ''),
              },
              'Copy error',
            ),
          ),
        ),
      ),
    );
  }
}
