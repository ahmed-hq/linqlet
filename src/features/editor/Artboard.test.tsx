import { createRef } from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Artboard } from './Artboard';

describe('Artboard', () => {
  it('scales the display box down while keeping the 1200x630 aspect ratio', () => {
    render(
      <Artboard displayWidth={600}>
        <p>cover content</p>
      </Artboard>,
    );

    expect(screen.getByTestId('artboard-viewport')).toHaveStyle({
      width: '600px',
      height: '315px',
    });
  });

  it('forwards a ref to the unscaled 1200x630 node used for export', () => {
    const ref = createRef<HTMLDivElement>();

    render(
      <Artboard displayWidth={600} ref={ref}>
        <p>cover content</p>
      </Artboard>,
    );

    expect(ref.current).toHaveStyle({ width: '1200px', height: '630px' });
    expect(ref.current).toHaveTextContent('cover content');
  });

  it('keeps the display scale off the ref node itself, so export renders at full fidelity', () => {
    const ref = createRef<HTMLDivElement>();

    render(
      <Artboard displayWidth={600} ref={ref}>
        <p>cover content</p>
      </Artboard>,
    );

    expect(ref.current?.style.transform).toBe('');
  });
});
