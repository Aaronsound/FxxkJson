import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createRef, type ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SEARCH_OPTIONS } from '../types/jsonTool';
import { buildJsonTreeIndex } from '../utils/jsonTreeIndex';
import { createJsonTreeViewStateCache } from '../utils/jsonTreeViewState';
import { createTranslator } from '../utils/i18n';
import { writeTextToClipboard } from '../utils/clipboard';
import type { TreeWorkerRequest } from '../workers/jsonTree.worker';
import JsonTreeView, { type JsonTreeViewHandle } from './JsonTreeView';

vi.mock('../utils/clipboard', () => ({ writeTextToClipboard: vi.fn(async () => {}) }));

class TreeWorkerMock {
  static instances: TreeWorkerMock[] = [];
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: { preventDefault: () => void }) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  terminate = vi.fn();
  text = '';
  constructor() {
    TreeWorkerMock.instances.push(this);
  }
  postMessage = vi.fn((message: TreeWorkerRequest) => {
    if (message.type === 'build' || message.type === 'attach') this.text = message.text;
  });
  emit(data: unknown) {
    this.onmessage?.({ data });
  }
  build() {
    this.emit({ type: 'built', index: buildJsonTreeIndex(this.text) });
  }
}

const fixture = '{"outer":[{"name":"first"},{"name":"second"}],"empty":{},"precise":9007199254740993}';
const initialProps = () => ({
  text: fixture,
  isDarkMode: false,
  isFindOpen: false,
  searchTerm: '',
  searchOptions: DEFAULT_SEARCH_OPTIONS,
  onSearchTermChange: vi.fn(),
  onSearchOptionsChange: vi.fn(),
  onCloseFind: vi.fn(),
  onSelect: vi.fn(),
  onEditValue: vi.fn(),
  onDeleteValue: vi.fn(),
  onRenameKey: vi.fn(),
  onUnescapeValue: vi.fn(),
  t: createTranslator('en'),
});

function setup(overrides: Partial<ComponentProps<typeof JsonTreeView>> = {}) {
  const props = { ...initialProps(), ...overrides };
  const ref = createRef<JsonTreeViewHandle>();
  const result = render(<JsonTreeView {...props} ref={ref} />);
  const worker = TreeWorkerMock.instances.at(-1)!;
  const node = (id: number) => result.container.querySelector<HTMLElement>(`[data-tree-id="${id}"]`)!;
  const toggle = (id: number) => fireEvent.click(within(node(id)).getByRole('button'));
  return { ...result, props, ref, worker, node, toggle };
}

// Rendering the virtual tree and querying its accessibility roles under coverage can
// take several seconds on shared Intel macOS runners. Runtime performance is
// checked separately by the large-file benchmarks and Electron E2E tests.
describe('JsonTreeView', { timeout: 30_000 }, () => {
  beforeEach(() => {
    TreeWorkerMock.instances = [];
    vi.stubGlobal('Worker', TreeWorkerMock);
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('builds only when mounted, shows summary rows and navigates to nested nodes', async () => {
    const { worker, node, toggle, ref, props, unmount } = setup();
    expect(screen.getByText('Building tree view…')).toBeInTheDocument();
    act(() => worker.build());
    expect(screen.getAllByRole('treeitem')).toHaveLength(4);
    expect(node(2)).toHaveAttribute('aria-label', 'outer · 2 items');
    toggle(2);
    toggle(3);
    fireEvent.click(node(4));
    expect(screen.getByLabelText('$.outer[0].name')).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'Node details' })).getByText('JSON Path', { exact: true })
    ).toBeInTheDocument();
    expect(props.onSelect).toHaveBeenCalledWith(expect.any(Number), expect.any(Number), ['outer', 0, 'name']);
    fireEvent.click(screen.getByText('Copy key'));
    await waitFor(() => expect(writeTextToClipboard).toHaveBeenCalledWith('name'));
    fireEvent.click(screen.getByText('Copy JSON Path'));
    await waitFor(() => expect(writeTextToClipboard).toHaveBeenCalledWith('$.outer[0].name'));
    fireEvent.click(screen.getByText('Copy value'));
    const request = worker.postMessage.mock.calls.at(-1)![0];
    expect(request).toMatchObject({ type: 'copy', mode: 'value' });
    if (request.type === 'copy')
      act(() => worker.emit({ type: 'copy-result', requestId: request.requestId, value: 'first' }));
    await waitFor(() => expect(writeTextToClipboard).toHaveBeenCalledWith('first'));
    fireEvent.click(screen.getByText('Edit current value'));
    expect(props.onEditValue).toHaveBeenCalled();
    toggle(2);
    expect(screen.queryByLabelText('$.outer[0].name')).not.toBeInTheDocument();
    act(() => ref.current!.unfoldAll());
    expect(screen.getAllByRole('treeitem')).toHaveLength(8);
    act(() => ref.current!.foldAll());
    expect(screen.getAllByRole('treeitem')).toHaveLength(1);
    act(() => ref.current!.revealOffset(fixture.indexOf('second')));
    expect(screen.getByLabelText('$.outer[1].name')).toBeInTheDocument();
    act(() => ref.current!.focus());
    expect(screen.getByRole('tree')).toHaveFocus();
    unmount();
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('supports keyboard navigation, folding, and context menu actions', () => {
    const { worker, node, props } = setup();
    act(() => worker.build());
    const tree = screen.getByRole('tree');
    fireEvent.keyDown(tree, { key: 'Home' });
    fireEvent.keyDown(tree, { key: 'ArrowDown' });
    fireEvent.keyDown(tree, { key: 'ArrowRight' });
    fireEvent.keyDown(tree, { key: 'ArrowRight' });
    expect(node(3)).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(tree, { key: 'Enter' });
    fireEvent.keyDown(tree, { key: 'ArrowDown' });
    expect(node(4)).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(tree, { key: 'ArrowUp' });
    fireEvent.keyDown(tree, { key: 'ArrowLeft' });
    fireEvent.keyDown(tree, { key: 'ArrowLeft' });
    expect(node(2)).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(tree, { key: 'End' });
    expect(screen.getByLabelText('$.precise')).toBeInTheDocument();
    fireEvent.contextMenu(node(8));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit current value' }));
    expect(props.onEditValue).toHaveBeenCalled();
  });

  it('reaches collapsed matches and loads another search batch', () => {
    vi.useFakeTimers();
    const { worker, props, rerender } = setup({ isFindOpen: true, searchTerm: 'name' });
    act(() => worker.build());
    act(() => vi.advanceTimersByTime(120));
    expect(worker.postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'search', query: 'name' }));
    const request = worker.postMessage.mock.calls.at(-1)![0];
    if (request.type !== 'search') throw new Error('Missing search');
    act(() =>
      worker.emit({
        type: 'search-result',
        requestId: request.requestId,
        matches: [{ offset: fixture.indexOf('"name"'), field: 'key', start: 0, end: 4 }],
        hasMore: true,
        next: { offset: 20, local: 0 },
      })
    );
    expect(screen.getByLabelText('$.outer[0].name')).toBeInTheDocument();
    expect(document.querySelector('.json-tree-match.active')).toHaveTextContent('name');
    expect(screen.getByRole('button', { name: /#1 \$\.outer\[0\]\.name/ })).toBeInTheDocument();
    fireEvent.click(screen.getByText('Load more'));
    const next = worker.postMessage.mock.calls.at(-1)![0];
    expect(next).toMatchObject({ type: 'search', start: 20 });
    if (next.type === 'search')
      act(() =>
        worker.emit({
          type: 'search-result',
          requestId: next.requestId,
          matches: [{ offset: fixture.lastIndexOf('"name"'), field: 'key', start: 0, end: 4 }],
          hasMore: false,
          next: { offset: 40, local: 0 },
        })
      );
    fireEvent.click(screen.getByRole('button', { name: /#2 \$\.outer\[1\]\.name/ }));
    expect(screen.getByLabelText('$.outer[1].name')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Previous' }));
    expect(screen.getByLabelText('$.outer[0].name')).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('Search node keys or values'), { target: { value: 'second' } });
    expect(props.onSearchTermChange).toHaveBeenCalledWith('second');
    rerender(<JsonTreeView {...props} searchTerm="second" />);
    act(() =>
      worker.emit({
        type: 'search-result',
        requestId: request.requestId,
        matches: [],
        hasMore: false,
        next: { offset: 0, local: 0 },
      })
    );
    expect(screen.queryByText('1/1')).not.toBeInTheDocument();
  });

  it('pages search results without rendering all matches and permits hiding the list', () => {
    vi.useFakeTimers();
    const text = JSON.stringify(Array.from({ length: 120 }, () => 'needle'));
    const { worker, container } = setup({ text, isFindOpen: true, searchTerm: 'needle' });
    act(() => worker.build());
    act(() => vi.advanceTimersByTime(120));
    expect(worker.postMessage.mock.calls.at(-1)?.[0]).toMatchObject({ type: 'search' });
    const request = worker.postMessage.mock.calls.at(-1)![0];
    if (request.type !== 'search') throw new Error('Missing search');
    act(() =>
      worker.emit({
        type: 'search-result',
        requestId: request.requestId,
        matches: Array.from(text.matchAll(/"needle"/g), (match) => ({
          offset: match.index,
          field: 'value',
          start: 1,
          end: 7,
        })),
        hasMore: false,
        next: { offset: text.length, local: 0 },
      })
    );
    expect(container.querySelectorAll('.json-tree-result')).toHaveLength(50);
    fireEvent.click(screen.getByRole('button', { name: 'Next results page' }));
    expect(screen.getByLabelText('$[50]')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next results page' }));
    expect(container.querySelectorAll('.json-tree-result')).toHaveLength(20);
    fireEvent.click(screen.getByRole('button', { name: /Search results/ }));
    expect(container.querySelectorAll('.json-tree-result')).toHaveLength(0);
  });

  it('locates exact paths, reports errors, and expands or collapses only the requested subtree', async () => {
    const text = '{"outer":[{"name":"first"},{"name":"second"}],"other":{"child":1},"dup":1,"dup":2}';
    const { worker, node } = setup({ text, isFindOpen: true });
    act(() => worker.build());
    fireEvent.contextMenu(node(2));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Expand node and all descendants' }));
    expect(node(6)).toBeInTheDocument();
    expect(node(7)).toHaveAttribute('aria-expanded', 'false');
    fireEvent.contextMenu(node(2));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Collapse node and all descendants' }));
    expect(node(3)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'JSON Path' }));
    const input = screen.getByRole('textbox', { name: 'JSON Path' });
    const locate = () => fireEvent.click(screen.getByRole('button', { name: 'Go to' }));
    fireEvent.change(input, { target: { value: '$.outer[1].name' } });
    locate();
    await waitFor(() => expect(screen.getByText('Node located')).toBeInTheDocument());
    expect(node(6)).toHaveAttribute('aria-selected', 'true');
    expect(node(3)).toHaveAttribute('aria-expanded', 'false');
    expect(node(7)).toHaveAttribute('aria-expanded', 'false');
    fireEvent.change(input, { target: { value: '$.outer[2]' } });
    locate();
    await waitFor(() => expect(screen.getByText('Node not found')).toBeInTheDocument());
    fireEvent.change(input, { target: { value: '$.dup' } });
    locate();
    await waitFor(() => expect(screen.getByText(/Duplicate keys make this path ambiguous/)).toBeInTheDocument());
    fireEvent.change(input, { target: { value: '$..name' } });
    locate();
    expect(screen.getByText(/Invalid path/)).toBeInTheDocument();
  });

  it('restores the browsing state only for the same document revision', () => {
    const cache = createJsonTreeViewStateCache();
    const first = setup({ documentKey: 'a:1', stateCache: cache });
    act(() => first.worker.build());
    first.toggle(2);
    first.toggle(3);
    fireEvent.click(first.node(4));
    fireEvent.keyDown(screen.getByRole('separator'), { key: 'ArrowLeft' });
    first.unmount();
    const second = setup({ documentKey: 'a:1', stateCache: cache });
    expect(second.worker.postMessage).toHaveBeenCalledWith({ type: 'attach', text: fixture });
    expect(second.container.querySelector('.json-tree-view')).toHaveAttribute('data-index-source', 'cache');
    expect(second.node(4)).toHaveAttribute('aria-selected', 'true');
    expect(second.node(2)).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('separator')).toHaveAttribute('aria-valuenow', '250');
    second.unmount();
    const edited = setup({ documentKey: 'a:2', stateCache: cache });
    act(() => edited.worker.build());
    expect(edited.node(2)).toHaveAttribute('aria-expanded', 'false');
    expect(edited.node(4)).toBeNull();
  });

  it('restores a confirmed node edit without reusing stale index IDs', async () => {
    const cache = createJsonTreeViewStateCache();
    const first = setup({ documentKey: 'a:1', rawRevision: 1, stateCache: cache });
    act(() => first.worker.build());
    first.toggle(2);
    first.toggle(3);
    first.toggle(5);
    fireEvent.click(first.node(4));
    act(() => first.ref.current!.prepareMutation({ kind: 'replace', path: ['outer', 0, 'name'] }, 2));
    first.unmount();
    const text = fixture.replace('"first"', '[1,2,3]');
    const second = setup({ documentKey: 'a:2', rawRevision: 2, stateCache: cache, text });
    expect(second.worker.postMessage).toHaveBeenCalledWith({ type: 'build', text });
    await act(async () => second.worker.build());
    expect(second.node(4)).toHaveAttribute('aria-selected', 'true');
    expect(second.node(8)).toHaveAttribute('aria-expanded', 'true');
    expect(second.node(9)).toBeInTheDocument();
    expect(screen.getByLabelText('$.outer[0].name')).toBeInTheDocument();
  });

  it('follows a revision-scoped text handoff and navigates directly to ancestors', async () => {
    const consumed = vi.fn();
    const { worker, node, ref, props } = setup({
      documentKey: 'a:1',
      navigation: { documentKey: 'a:1', mode: 'tree', start: fixture.indexOf('second') },
      onNavigationConsumed: consumed,
    });
    act(() => worker.build());
    expect(node(6)).toHaveAttribute('aria-selected', 'true');
    expect(consumed).toHaveBeenCalled();
    expect(ref.current!.getSelectedOffset()?.path).toEqual(['outer', 1, 'name']);
    fireEvent.click(screen.getByTitle('Go to ancestor [1]'));
    expect(node(5)).toHaveAttribute('aria-selected', 'true');
    expect(props.onSelect).toHaveBeenLastCalledWith(expect.any(Number), expect.any(Number), ['outer', 1]);
    fireEvent.click(screen.getByTitle('Go to ancestor .outer'));
    expect(node(2)).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByTitle('Go to ancestor $'));
    expect(node(1)).toHaveAttribute('aria-selected', 'true');
  });

  it('favorites exact paths, restores them after edits and reports missing nodes', async () => {
    const cache = createJsonTreeViewStateCache();
    const first = setup({ documentKey: 'a:1', stateCache: cache });
    act(() => first.worker.build());
    first.toggle(2);
    first.toggle(3);
    fireEvent.click(first.node(4));
    fireEvent.click(screen.getByRole('button', { name: 'Add favorite' }));
    expect(screen.getByRole('button', { name: 'Remove favorite' })).toBeInTheDocument();
    first.unmount();
    const second = setup({ documentKey: 'a:2', stateCache: cache, text: fixture.replace('"first"', '"edited"') });
    act(() => second.worker.build());
    fireEvent.click(screen.getByRole('button', { name: /Favorites \(1\)/ }));
    fireEvent.click(screen.getByRole('button', { name: '$.outer[0].name' }));
    await waitFor(() => expect(second.node(4)).toHaveAttribute('aria-selected', 'true'));
    expect(screen.getByText('"edited"', { selector: 'pre' })).toBeInTheDocument();
    second.unmount();
    const third = setup({ documentKey: 'a:3', stateCache: cache, text: '{"other":1}' });
    act(() => third.worker.build());
    fireEvent.click(screen.getByRole('button', { name: /Favorites \(1\)/ }));
    fireEvent.click(screen.getByRole('button', { name: '$.outer[0].name' }));
    await waitFor(() => expect(screen.getByText('Node not found')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Remove favorite: $.outer[0].name' }));
    expect(screen.queryByRole('button', { name: /Favorites/ })).not.toBeInTheDocument();
  });

  it('pages long values and reports copy errors', async () => {
    const { worker, node } = setup({ text: JSON.stringify({ text: 'x'.repeat(9000) + 'tail' }) });
    act(() => worker.build());
    fireEvent.click(node(2));
    expect(screen.queryByLabelText('Full value')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('View full value'));
    fireEvent.click(screen.getByText('Next section'));
    expect(screen.getByText(/tail"$/)).toBeInTheDocument();
    fireEvent.click(screen.getByText('Previous section'));
    expect(screen.queryByText(/tail"$/)).not.toBeInTheDocument();
    vi.mocked(writeTextToClipboard).mockRejectedValueOnce(new Error('clipboard'));
    fireEvent.click(screen.getByText('Copy key'));
    await waitFor(() => expect(screen.getByText('Copy failed')).toBeInTheDocument());
    const hideDetails = within(screen.getByRole('region', { name: 'Node details' })).getByRole('button', {
      name: 'Hide node details',
    });
    hideDetails.focus();
    fireEvent.click(hideDetails);
    expect(screen.queryByRole('region', { name: 'Node details' })).not.toBeInTheDocument();
    const showDetails = screen.getByRole('button', { name: 'Show node details' });
    expect(showDetails).toHaveTextContent('Node details');
    expect(showDetails).toHaveAttribute('aria-expanded', 'false');
    expect(showDetails).toHaveFocus();
    fireEvent.click(showDetails);
    expect(screen.getByRole('region', { name: 'Node details' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hide node details' })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Hide node details' })).toHaveAttribute('aria-expanded', 'true');
    expect(node(2)).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('columnheader', { name: 'Key' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Value' })).toBeInTheDocument();
    const divider = screen.getByRole('separator', { name: 'Resize node details' });
    fireEvent.keyDown(divider, { key: 'ArrowLeft' });
    expect(divider).toHaveAttribute('aria-valuenow', '250');
    fireEvent.keyDown(divider, { key: 'ArrowRight' });
    expect(divider).toHaveAttribute('aria-valuenow', '230');
  });

  it('summarizes containers and reveals or copies complete values on demand', async () => {
    const text = '{"items":[{"id":9007199254740993,"name":"x"},2],"emptyArray":[],"emptyObject":{},"flag":true}';
    const { worker, node } = setup({ text });
    act(() => worker.build());
    const details = () => within(screen.getByRole('region', { name: 'Node details' }));
    fireEvent.click(node(2));
    expect(details().getByText('Array (2 items)')).toBeInTheDocument();
    expect(screen.queryByLabelText('Full value')).not.toBeInTheDocument();
    fireEvent.click(details().getByText('View full value'));
    expect(screen.getByLabelText('Full value')).toHaveTextContent('[{"id":9007199254740993,"name":"x"},2]');
    fireEvent.click(details().getByText('Copy full value'));
    const request = worker.postMessage.mock.calls.at(-1)![0];
    expect(request).toMatchObject({ type: 'copy', mode: 'value', start: 9, end: text.indexOf(',"emptyArray"') });
    if (request.type === 'copy')
      act(() =>
        worker.emit({
          type: 'copy-result',
          requestId: request.requestId,
          value: text.slice(request.start, request.end),
        })
      );
    await waitFor(() => expect(writeTextToClipboard).toHaveBeenCalledWith('[{"id":9007199254740993,"name":"x"},2]'));
    fireEvent.click(details().getByText('Hide full value'));
    expect(screen.queryByLabelText('Full value')).not.toBeInTheDocument();
    fireEvent.click(node(1));
    expect(details().getByText('Object (4 fields)')).toBeInTheDocument();
    fireEvent.click(details().getByText('View full value'));
    fireEvent.click(node(7));
    expect(details().getByText('[]')).toBeInTheDocument();
    expect(screen.queryByLabelText('Full value')).not.toBeInTheDocument();
    fireEvent.click(node(8));
    expect(details().getByText('{}')).toBeInTheDocument();
    expect(details().queryByText('View full value')).not.toBeInTheDocument();
    fireEvent.click(node(9));
    expect(details().getByText('true')).toBeInTheDocument();
  });

  it('reports worker errors and keeps an empty document idle', () => {
    const empty = setup({ text: '' });
    expect(TreeWorkerMock.instances).toHaveLength(0);
    empty.unmount();
    const { worker } = setup();
    act(() => worker.emit({ type: 'error' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load the tree');
  });
});
