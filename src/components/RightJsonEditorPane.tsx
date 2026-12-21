import type { OnMount } from '@monaco-editor/react';
import { type FC, type MutableRefObject, Suspense, lazy, useMemo, useEffect } from 'react';
import type {
  JsonEditPath,
  JsonSearchOptions,
  LargeJsonFoldState,
  LargeJsonSearchMatch,
  LargeJsonViewerData,
} from '../types/jsonTool';
import { createTranslator, type I18nKey } from '../utils/i18n';
import JsonMonacoEditor from './JsonMonacoEditor';
import LargeJsonReadonlyViewer, { type LargeJsonReadonlyViewerHandle } from './LargeJsonReadonlyViewer';
import type { PaneFindPathItem } from './PaneFindWidget';
import PaneFindWidget from './PaneFindWidget';
import PaneProcessingStatus from './PaneProcessingStatus';
import './JsonTreeView.css';
import { createJsonTreeViewStateCache } from '../utils/jsonTreeViewState';
import type { JsonTreeViewHandle } from './JsonTreeView';
import type { JsonTreeViewStateCache } from '../utils/jsonTreeViewState';
import type { JsonViewNavigation } from '../utils/jsonViewNavigation';

const JsonTreeView = lazy(() => import('./JsonTreeView'));

interface RightJsonEditorPaneProps {
  viewNavigation?: JsonViewNavigation | null;
  onViewNavigationConsumed?: () => void;
  onTextOffset?: (offset: number) => void;
  viewMode?: 'text' | 'tree';
  onViewModeChange?: (mode: 'text' | 'tree') => void;
  treeDocumentKey?: string;
  treeRawRevision?: number;
  treeStateCache?: JsonTreeViewStateCache;
  treeViewerRef?: MutableRefObject<JsonTreeViewHandle | null>;
  onSelectTreeNode?: (offset: number, end: number, path: JsonEditPath) => void;
  activeLargeViewerFoldState: LargeJsonFoldState;
  activeLargeViewerData: LargeJsonViewerData | null;
  activeRightMatchCount: number;
  formattedValue: string;
  isBuildingDedicatedRightViewer: boolean;
  isDarkMode: boolean;
  isFormattingActiveTab: boolean;
  isImportingActiveTab: boolean;
  isLargeFileMode: boolean;
  isRightFindOpen: boolean;
  isRightSearchLoadingMore: boolean;
  largeViewerMatches: LargeJsonSearchMatch[];
  largeViewerRef: MutableRefObject<LargeJsonReadonlyViewerHandle | null>;
  normalizedRightMatchIndex: number;
  processingStageText: string | null;
  rightMatchIndex: number;
  rightPaneMetaText: string;
  rightPinnedPaths: PaneFindPathItem[];
  rightRecentSearches: string[];
  rightSearchHasMore: boolean;
  rightSearchOptions: JsonSearchOptions;
  rightSearchTerm: string;
  rightSelectedRange: { start: number; end: number } | null;
  shouldEnableRightPaneFolding: boolean;
  shouldUseDedicatedRightViewer: boolean;
  wrapLongLines: boolean;
  onCloseRightFind: () => void;
  onCopyRightCompactJson: (offset: number) => void;
  onCopyRightFormattedJson: (offset: number) => void;
  onCopyRightKey: (offset: number) => void;
  onCopyRightPath: (offset: number) => void;
  onCopyRightValue: (offset: number) => void;
  onDeleteRightValue: (offset: number) => void;
  onEditRightValue: (offset: number) => void;
  onLoadMoreRightSearch: () => void;
  onLocateRightOffset: (offset: number) => void;
  onNextRight: () => void;
  onOpenRightFind: () => void;
  onPinCurrentRightPath: () => void;
  onPrevRight: () => void;
  onRenameRightKey: (offset: number) => void;
  onRightFoldStateChange: (state: LargeJsonFoldState) => void;
  onRightMatchCountChange: (count: number) => void;
  onRightMount: OnMount;
  onRightSearchOptionsChange: (options: JsonSearchOptions) => void;
  onRightSearchTermChange: (value: string) => void;
  onSelectRightPinnedPath: (id: string) => void;
  onSelectRightRecentSearch: (value: string) => void;
  onUnescapeRightValue: (offset: number) => void;
  t?: (key: I18nKey, params?: Record<string, string | number>) => string;
}

const defaultT = createTranslator('zh');

const RightJsonEditorPane: FC<RightJsonEditorPaneProps> = ({
  viewNavigation,
  onViewNavigationConsumed,
  onTextOffset,
  viewMode = 'text',
  onViewModeChange,
  treeDocumentKey,
  treeRawRevision,
  treeStateCache: sharedTreeStateCache,
  treeViewerRef,
  onSelectTreeNode,
  activeLargeViewerFoldState,
  activeLargeViewerData,
  activeRightMatchCount,
  formattedValue,
  isBuildingDedicatedRightViewer,
  isDarkMode,
  isFormattingActiveTab,
  isImportingActiveTab,
  isLargeFileMode,
  isRightFindOpen,
  isRightSearchLoadingMore,
  largeViewerMatches,
  largeViewerRef,
  normalizedRightMatchIndex,
  processingStageText,
  rightMatchIndex,
  rightPaneMetaText,
  rightPinnedPaths,
  rightRecentSearches,
  rightSearchHasMore,
  rightSearchOptions,
  rightSearchTerm,
  rightSelectedRange,
  shouldEnableRightPaneFolding,
  shouldUseDedicatedRightViewer,
  wrapLongLines,
  onCloseRightFind,
  onCopyRightCompactJson,
  onCopyRightFormattedJson,
  onCopyRightKey,
  onCopyRightPath,
  onCopyRightValue,
  onDeleteRightValue,
  onEditRightValue,
  onLoadMoreRightSearch,
  onLocateRightOffset,
  onNextRight,
  onOpenRightFind,
  onPinCurrentRightPath,
  onPrevRight,
  onRenameRightKey,
  onRightFoldStateChange,
  onRightMatchCountChange,
  onRightMount,
  onRightSearchOptionsChange,
  onRightSearchTermChange,
  onSelectRightPinnedPath,
  onSelectRightRecentSearch,
  onUnescapeRightValue,
  t = defaultT,
}) => {
  const treeStateCache = useMemo(() => sharedTreeStateCache ?? createJsonTreeViewStateCache(), [sharedTreeStateCache]);
  const navigation =
    viewNavigation?.documentKey === treeDocumentKey && viewNavigation?.mode === viewMode ? viewNavigation : null;
  useEffect(() => {
    if (viewNavigation && !navigation) onViewNavigationConsumed?.();
  }, [viewNavigation, navigation, onViewNavigationConsumed]);
  return (
    <div
      className="editor-pane right-editor-pane"
      style={{
        flex: '0 1 auto',
        minWidth: 0,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        overscrollBehavior: 'contain',
      }}
    >
      <div className={`editor-pane-header ${isDarkMode ? 'dark' : ''}`}>
        <strong className="editor-pane-header-title">{t('pane.formattedTitle')}</strong>
        <span className={`editor-pane-header-meta ${isDarkMode ? 'dark' : ''}`}>{rightPaneMetaText}</span>
        {viewMode === 'text' &&
          (shouldUseDedicatedRightViewer || isBuildingDedicatedRightViewer || isLargeFileMode) && (
            <div className="editor-pane-header-flags">
              <span
                className={`editor-pane-header-flag ${shouldUseDedicatedRightViewer || isBuildingDedicatedRightViewer ? 'visible' : ''}`}
              >
                {t('pane.lightFoldMode')}
              </span>
              <span className={`editor-pane-header-flag ${isLargeFileMode ? 'visible' : ''}`}>
                {t('pane.lightMode')}
              </span>
            </div>
          )}
        {onViewModeChange && (
          <div className="json-view-switch" role="group" aria-label={t('tree.viewMode')}>
            <button type="button" aria-pressed={viewMode === 'text'} onClick={() => onViewModeChange('text')}>
              {t('tree.textView')}
            </button>
            <button type="button" aria-pressed={viewMode === 'tree'} onClick={() => onViewModeChange('tree')}>
              {t('tree.title')}
            </button>
          </div>
        )}
        <button
          type="button"
          className="json-tree-search-trigger"
          onClick={onOpenRightFind}
          aria-expanded={isRightFindOpen}
          title={t(viewMode === 'tree' ? 'tree.search' : 'pane.rightSearchPlaceholder')}
          aria-label={t(viewMode === 'tree' ? 'tree.search' : 'pane.rightSearchPlaceholder')}
        >
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <circle cx="6.5" cy="6.5" r="4.5" stroke="currentColor" strokeWidth="1.5" />
            <path d="M10 10l4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      <div className={`editor-pane-body ${isRightFindOpen && viewMode === 'text' ? 'pane-find-open' : ''}`}>
        {isRightFindOpen && viewMode === 'text' && (
          <PaneFindWidget
            value={rightSearchTerm}
            currentIndex={activeRightMatchCount > 0 ? normalizedRightMatchIndex + 1 : 0}
            matchCount={activeRightMatchCount}
            hasMore={rightSearchHasMore}
            isLoadingMore={isRightSearchLoadingMore}
            recentSearches={rightRecentSearches}
            favoritePaths={rightPinnedPaths}
            canPinPath={Boolean(rightSelectedRange)}
            isDarkMode={isDarkMode}
            placeholder={t('pane.rightSearchPlaceholder')}
            searchOptions={rightSearchOptions}
            onChange={onRightSearchTermChange}
            onSearchOptionsChange={onRightSearchOptionsChange}
            onLoadMore={onLoadMoreRightSearch}
            onSelectRecentSearch={onSelectRightRecentSearch}
            onPinPath={onPinCurrentRightPath}
            onSelectFavoritePath={onSelectRightPinnedPath}
            onPrev={onPrevRight}
            onNext={onNextRight}
            onClose={onCloseRightFind}
            t={t}
          />
        )}
        <div className="editor-pane-content">
          {viewMode === 'tree' ? (
            <Suspense fallback={<PaneProcessingStatus message={t('tree.building')} />}>
              <JsonTreeView
                key={treeDocumentKey}
                documentKey={treeDocumentKey}
                navigation={navigation}
                onNavigationConsumed={onViewNavigationConsumed}
                rawRevision={treeRawRevision}
                stateCache={treeStateCache}
                ref={treeViewerRef}
                text={formattedValue}
                isDarkMode={isDarkMode}
                isFindOpen={isRightFindOpen}
                searchTerm={rightSearchTerm}
                searchOptions={rightSearchOptions}
                onSearchTermChange={onRightSearchTermChange}
                onSearchOptionsChange={onRightSearchOptionsChange}
                onCloseFind={onCloseRightFind}
                onSelect={onSelectTreeNode ?? (() => {})}
                onEditValue={onEditRightValue}
                onDeleteValue={onDeleteRightValue}
                onRenameKey={onRenameRightKey}
                onUnescapeValue={onUnescapeRightValue}
                t={t}
              />
            </Suspense>
          ) : shouldUseDedicatedRightViewer && activeLargeViewerData ? (
            <LargeJsonReadonlyViewer
              ref={largeViewerRef}
              text={formattedValue}
              data={activeLargeViewerData}
              isDarkMode={isDarkMode}
              wrapLongLines={wrapLongLines}
              foldState={activeLargeViewerFoldState}
              searchTerm={rightSearchTerm}
              searchOptions={rightSearchOptions}
              searchMatches={largeViewerMatches}
              activeMatchIndex={rightMatchIndex}
              selectedRange={rightSelectedRange}
              navigationOffset={navigation?.start}
              onNavigationConsumed={onViewNavigationConsumed}
              onFoldStateChange={onRightFoldStateChange}
              onMatchCountChange={onRightMatchCountChange}
              onLocateOffset={(offset) => {
                onTextOffset?.(offset);
                onLocateRightOffset(offset);
              }}
              onCopyPath={onCopyRightPath}
              onCopyKey={onCopyRightKey}
              onCopyValue={onCopyRightValue}
              onCopyCompactJson={onCopyRightCompactJson}
              onCopyFormattedJson={onCopyRightFormattedJson}
              onEditValue={onEditRightValue}
              onDeleteValue={onDeleteRightValue}
              onRenameKey={onRenameRightKey}
              onUnescapeValue={onUnescapeRightValue}
              onOpenFind={onOpenRightFind}
              t={t}
            />
          ) : !isBuildingDedicatedRightViewer ? (
            <JsonMonacoEditor
              onMount={(editor, monaco) => {
                onRightMount(editor, monaco);
                const model = editor.getModel();
                if (navigation && model) {
                  const position = model.getPositionAt(navigation.start);
                  editor.setPosition(position, 'tree-navigation');
                  editor.revealPositionInCenter(position);
                  // Monaco automatically opens folded ancestors after cursor
                  // movement. Recenter once its folding state has settled.
                  void editor
                    .getAction('editor.unfold')
                    ?.run({ direction: 'up', levels: 1000, selectionLines: [position.lineNumber - 1] })
                    .then(() => {
                      if (editor.getModel() === model) editor.revealPositionInCenter(position);
                    })
                    .catch(() => {});
                  onViewNavigationConsumed?.();
                }
              }}
              isDarkMode={isDarkMode}
              largeMode={isLargeFileMode}
              wrapLongLines={wrapLongLines}
              readOnly
              enableStructuralFolding={shouldEnableRightPaneFolding}
              height="100%"
            />
          ) : null}
        </div>
        {!formattedValue && !isImportingActiveTab && !isBuildingDedicatedRightViewer && (
          <div className="editor-empty-state">
            <div className="editor-empty-state-mark" aria-hidden="true">
              {'[ ]'}
            </div>
            <strong>
              {processingStageText ?? (isFormattingActiveTab ? t('pane.formatting') : t('pane.formattedPlaceholder'))}
            </strong>
            {!processingStageText && !isFormattingActiveTab && <span>{t('pane.formattedEmptyHint')}</span>}
          </div>
        )}
        {isBuildingDedicatedRightViewer && !isImportingActiveTab && (
          <PaneProcessingStatus message={processingStageText ?? t('pane.buildingLargeViewer')} />
        )}
        {processingStageText && !isBuildingDedicatedRightViewer && (
          <PaneProcessingStatus message={processingStageText} />
        )}
      </div>
    </div>
  );
};

export default RightJsonEditorPane;
