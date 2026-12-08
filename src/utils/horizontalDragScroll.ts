/**
 * Global Desktop Mouse Click-and-Drag + Shift+Wheel Horizontal Scroller
 * Enables natural mouse drag on any `.overflow-x-auto` container while keeping
 * native touch swipe, trackpad scroll, normal button/tab clicks, and text inputs intact.
 */

const DRAG_THRESHOLD_PX = 6;

const INTERACTIVE_FORM_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT', 'OPTION']);

export function attachHorizontalDragScroll(): () => void {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return () => {};
  }

  let activeContainer: HTMLElement | null = null;
  let startX = 0;
  let startScrollLeft = 0;
  let hasDragged = false;
  let suppressNextClick = false;

  const findScrollableContainer = (target: EventTarget | null): HTMLElement | null => {
    if (!(target instanceof Element)) return null;
    if (INTERACTIVE_FORM_TAGS.has(target.tagName) || target.closest('[data-no-drag-scroll]')) {
      return null;
    }
    const container = target.closest('.overflow-x-auto') as HTMLElement | null;
    if (!container) return null;
    if (container.scrollWidth <= container.clientWidth + 2) return null;
    return container;
  };

  const onMouseDown = (e: MouseEvent) => {
    if (e.button !== 0) return;
    const container = findScrollableContainer(e.target);
    if (!container) return;

    activeContainer = container;
    startX = e.clientX;
    startScrollLeft = container.scrollLeft;
    hasDragged = false;
  };

  const onMouseMove = (e: MouseEvent) => {
    if (!activeContainer) return;
    const dx = e.clientX - startX;
    if (!hasDragged && Math.abs(dx) > DRAG_THRESHOLD_PX) {
      hasDragged = true;
      activeContainer.setAttribute('data-dragging', 'true');
    }
    if (hasDragged) {
      activeContainer.scrollLeft = startScrollLeft - dx;
    }
  };

  const endDrag = () => {
    if (!activeContainer) return;
    if (hasDragged) {
      suppressNextClick = true;
      window.setTimeout(() => {
        suppressNextClick = false;
      }, 0);
    }
    activeContainer.removeAttribute('data-dragging');
    activeContainer = null;
    hasDragged = false;
  };

  const onClickCapture = (e: MouseEvent) => {
    if (suppressNextClick) {
      suppressNextClick = false;
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const onWheel = (e: WheelEvent) => {
    if (!e.shiftKey || e.deltaY === 0) return;
    const target = e.target instanceof Element ? (e.target.closest('.overflow-x-auto') as HTMLElement | null) : null;
    if (!target || target.scrollWidth <= target.clientWidth + 2) return;
    e.preventDefault();
    target.scrollLeft += e.deltaY;
  };

  document.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('mouseup', endDrag);
  window.addEventListener('blur', endDrag);
  document.addEventListener('click', onClickCapture, true);
  document.addEventListener('wheel', onWheel, { passive: false });

  return () => {
    document.removeEventListener('mousedown', onMouseDown);
    window.removeEventListener('mousemove', onMouseMove);
    window.removeEventListener('mouseup', endDrag);
    window.removeEventListener('blur', endDrag);
    document.removeEventListener('click', onClickCapture, true);
    document.removeEventListener('wheel', onWheel);
  };
}
