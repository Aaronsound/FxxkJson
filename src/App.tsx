import type { OnMount } from '@monaco-editor/react';
import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { JsonTreeViewHandle } from './components/JsonTreeView';
import { createJsonTreeViewStateCache } from './utils/jsonTreeViewState';
import type { TreeMutation } from './utils/jsonTreeMutationState';
import type { JsonViewNavigation } from './utils/jsonViewNavigation';
import { formatJsonPath } from './utils/jsonPath';
import JsonToolAppView from './components/JsonToolAppView';
import { createJsonToolWorkspaceProps } from './hooks/createJsonToolWorkspaceProps';
import { useActiveJsonTabState } from './hooks/useActiveJsonTabState';
import { useContextualFindShortcut } from './hooks/useContextualFindShortcut';
import { useDismissRightNodeSelection } from './hooks/useDismissRightNodeSelection';
import { useE2eTestBridge } from './hooks/useE2eTestBridge';
import { useJsonEditActions } from './hooks/useJsonEditActions';
import { useJsonEditorModelSync } from './hooks/useJsonEditorModelSync';
import { useJsonEditorRuntimeEffects } from './hooks/useJsonEditorRuntimeEffects';
import { useJsonEditSession } from './hooks/useJsonEditSession';
import { useJsonFormattingWorker } from './hooks/useJsonFormattingWorker';
import { useJsonImportActions } from './hooks/useJsonImportActions';
import { useJsonImportDropZone } from './hooks/useJsonImportDropZone';
import { useJsonPaneSearchActions } from './hooks/useJsonPaneSearchActions';
import { useJsonPerformanceTracking } from './hooks/useJsonPerformanceTracking';
import { useJsonTabArtifacts } from './hooks/useJsonTabArtifacts';
import { useJsonToolContentActions } from './hooks/useJsonToolContentActions';
import { useJsonToolDerivedState } from './hooks/useJsonToolDerivedState';
import { useJsonToolDialogs } from './hooks/useJsonToolDialogs';
import { useJsonToolPaneSearchStates } from './hooks/useJsonToolPaneSearchStates';
import { useJsonToolPreferences } from './hooks/useJsonToolPreferences';
import { useJsonToolRefs, usePreserveActiveTabViewState } from './hooks/useJsonToolRefs';
import { useJsonToolSearchEffects } from './hooks/useJsonToolSearchEffects';
import { useJsonToolStateSetters } from './hooks/useJsonToolStateSetters';
import { useJsonToolTabActions } from './hooks/useJsonToolTabActions';
import { getUtf8ByteLength } from './utils/jsonDocumentMetrics';
import { useJsonToolTabsState } from './hooks/useJsonToolTabsState';
import { useJsonToolViewerState } from './hooks/useJsonToolViewerState';
import { useJsonToolWorkspaceActions } from './hooks/useJsonToolWorkspaceActions';
import { useLeftEditorActions } from './hooks/useLeftEditorActions';
import { useLeftEditorContextMenu } from './hooks/useLeftEditorContextMenu';
import { useLeftPaneSearchResults } from './hooks/useLeftPaneSearchResults';
import { useRightEditorActions } from './hooks/useRightEditorActions';
import { useRightEditorContextMenuState } from './hooks/useRightEditorContextMenuState';
import { useRightEditorDiagnostics } from './hooks/useRightEditorDiagnostics';
import { useRightNodeActions } from './hooks/useRightNodeActions';
import { useRightNodeEditOpeners } from './hooks/useRightNodeEditOpeners';
import { useRightNodeMutationDialog } from './hooks/useRightNodeMutationDialog';
import { useRightNodeSelectionHighlight } from './hooks/useRightNodeSelectionHighlight';
import { useRightPaneNavigationActions } from './hooks/useRightPaneNavigationActions';
import { useRightSearchQuickAccess } from './hooks/useRightSearchQuickAccess';
import { INITIAL_TAB_ID } from './types/jsonTool';
import './App.css';
import { useJsonErrorNavigation } from './hooks/useJsonErrorNavigation';

const App: React.FC = () => {
  const [rightViewMode, setRightViewMode] = useState<'text' | 'tree'>('text');
  const treeViewerRef = useRef<JsonTreeViewHandle | null>(null);
  const treeStateCache = useMemo(() => createJsonTreeViewStateCache(), []);
  const [viewNavigation, setViewNavigation] = useState<JsonViewNavigation | null>(null);
  const textAnchorRef = useRef<{ documentKey: string; offset: number } | null>(null);
  const {
    activeTabId,
    warningsByTab,
    setTabWarning,
    cancelRenaming,
    documentMetaByTab,
    errorsByTab,
    errorLocationsByTab,
    finishRenaming,
    handleRenamingChange,
    importingByTab,
    initializeTabState,
    isFormattingByTab,
    largeFileLocateEnabledByTab,
    largeModeByTab,
    removeTabState,
    renameTab,
    renamingTab,
    setActiveTabId,
    setDocumentMeta,
    setTabError,
    setTabFormatting,
    setTabImporting,
    setTabLargeModeState,
    setLargeFileLocateEnabledState,
    setStructureStatusState,
    setTabs,
    startRenamingTab,
    structureStatusByTab,
    tabs,
  } = useJsonToolTabsState({
    initialTabId: INITIAL_TAB_ID,
    initialTabTitle: 'HelloJson',
  });
  useEffect(() => {
    treeStateCache.prune(documentMetaByTab);
    const anchor = textAnchorRef.current;
    if (
      anchor &&
      !Object.entries(documentMetaByTab).some(([id, meta]) => `${id}:${meta.formattedRevision}` === anchor.documentKey)
    )
      textAnchorRef.current = null;
  }, [treeStateCache, documentMetaByTab]);
  useEffect(() => {
    textAnchorRef.current = null;
    setViewNavigation(null);
  }, [activeTabId]);
  const {
    isLeftFindOpen,
    isLeftSearchLoadingMore,
    isRightFindOpen,
    isRightSearchLoadingMore,
    leftMatchIndex,
    leftMatches,
    leftSearchHasMore,
    leftSearchNextOffset,
    leftSearchOptions,
    leftSearchTerm,
    resetLeftSearchPaging,
    resetLeftSearchState,
    resetRightSearchPaging,
    resetRightSearchState,
    rightMatchIndex,
    rightMatches,
    rightSearchCache,
    rightSearchHasMore,
    rightSearchNextOffset,
    rightSearchOptions,
    rightSearchTerm,
    setIsLeftFindOpen,
    setIsLeftSearchLoadingMore,
    setIsRightFindOpen,
    setIsRightSearchLoadingMore,
    setLeftMatchIndex,
    setLeftMatches,
    setLeftSearchHasMore,
    setLeftSearchNextOffset,
    setLeftSearchOptions,
    setLeftSearchTerm,
    setRightMatchIndex,
    setRightMatches,
    setRightSearchHasMore,
    setRightSearchNextOffset,
    setRightSearchOptions,
    setRightSearchTerm,
  } = useJsonToolPaneSearchStates();
  const {
    largeViewerMatchCount,
    largeViewerMatches,
    leftReplaceText,
    setLargeViewerMatchCount,
    setLargeViewerMatches,
    setLeftReplaceText,
  } = useJsonToolViewerState();
  const {
    accentTheme,
    isDarkMode,
    language,
    setAccentTheme,
    setIsDarkMode,
    setLanguage,
    setShowPerformancePanel,
    setWrapLongLines,
    showPerformancePanel,
    t,
    wrapLongLines,
  } = useJsonToolPreferences();
  const {
    isAboutOpen,
    isArchitectureWarningDismissed,
    isCompareOpen,
    isDiagnosticsLogOpen,
    runtimeInfo,
    setIsAboutOpen,
    setIsArchitectureWarningDismissed,
    setIsCompareOpen,
    setIsDiagnosticsLogOpen,
  } = useJsonToolDialogs();
  const {
    initializeTabArtifacts,
    largeRawViewerDataByTab,
    largeViewerFoldStateByTab,
    largeViewerDataByTab,
    largeViewerStatusByTab,
    locateFeedbackByTab,
    processingStageByTab,
    removeTabArtifactsState,
    rightNodeSelectionByTab,
    setLargeRawViewerDataByTab,
    setLargeViewerFoldStateByTab,
    setLargeViewerDataByTab,
    setLargeViewerStatusByTab,
    setLocateFeedbackByTab,
    setProcessingStageByTab,
    setRightNodeSelectionByTab,
  } = useJsonTabArtifacts(INITIAL_TAB_ID);

  const {
    activeTabIdRef,
    fileInputRef,
    formattedTextByTabRef,
    largeFileLocateEnabledRef,
    largeModeRef,
    largeRawViewerRef,
    largeViewerRef,
    leftEditorRef,
    leftSearchWorkerRevisionRef,
    leftViewStateByTabRef,
    previousActiveTabIdRef,
    rawTextByTabRef,
    rawRevisionByTabRef,
    rightContextMenuOffsetByTabRef,
    rightDecorationIdsRef,
    rightEditorRef,
    rightViewStateByTabRef,
    structureStatusRef,
    suppressLeftChangeRef,
    workerStructureEnabledRef,
  } = useJsonToolRefs(INITIAL_TAB_ID);
  const {
    beginPerformanceSession,
    clearPerformanceState,
    logEvent,
    mutatePerformanceSession,
    performanceByTab,
    performanceHistory,
    performanceSessionsRef,
    setPerformanceByTab,
    syncPerformanceSnapshot,
  } = useJsonPerformanceTracking({
    activeTabIdRef,
    initialTabId: INITIAL_TAB_ID,
  });
  const {
    closeEditJson,
    editJsonBusyLabel,
    editJsonError,
    editJsonErrorLocation,
    editJsonSession,
    editJsonValueRef,
    hasCopiedLiteral,
    openDocumentEditSession,
    openNodeEditSession,
    setEditJsonBusyLabel,
    setEditJsonError,
    showCopyLiteralNotice,
  } = useJsonEditSession();
  const {
    cancelMutationDialog,
    confirmDeleteDialog,
    confirmRenameDialog,
    dialogState: rightNodeMutationDialog,
    requestDeleteNode,
    requestRenameKey,
  } = useRightNodeMutationDialog();

  const {
    activeDocumentMeta,
    activeLargeRawViewerData,
    activeLargeViewerFoldState,
    activeLargeViewerData,
    activeLargeViewerStatus,
    activeLocateFeedback,
    activePerformanceSnapshot,
    activeProcessingStage,
    activeRawText,
    activeRightNodeSelection,
    activeRightSelectedRange,
    activeTab,
    canEditJson,
    canEnableLargeFileLocate,
    canUseRightPaneFolding,
    currentError,
    currentStructureStatus,
    formattedValue,
    importingFileName,
    isBuildingDedicatedRightViewer,
    isFormattingActiveTab,
    isImportingActiveTab,
    isLargeFileLocateEnabled,
    isLargeFileMode,
    shouldEnableRightPaneFolding,
    shouldUseDedicatedLeftViewer,
    shouldUseDedicatedRightViewer,
    usesLightweightLocate,
  } = useActiveJsonTabState({
    ...{ activeTabId, documentMetaByTab, errorsByTab },
    formattedTextByTab: formattedTextByTabRef.current,
    ...{ importingByTab, isFormattingByTab, largeFileLocateEnabledByTab, largeModeByTab },
    ...{ largeRawViewerDataByTab, largeViewerFoldStateByTab, largeViewerDataByTab, largeViewerStatusByTab },
    ...{ locateFeedbackByTab, performanceByTab, processingStageByTab },
    rawTextByTab: rawTextByTabRef.current,
    ...{ rightNodeSelectionByTab, structureStatusByTab, tabs },
  });
  const { activeRightPinnedPathItems, getPinnedPath, pinRightPath, rememberRightSearchTerm, rightRecentSearches } =
    useRightSearchQuickAccess(activeTab?.id ?? null);
  const { rightEditorContextMenu, setRightEditorContextMenu } = useRightEditorContextMenuState(
    activeTabId,
    shouldUseDedicatedRightViewer
  );
  const canControlRightPaneFolding = Boolean(
    formattedValue &&
      (rightViewMode === 'tree' ||
        (!isBuildingDedicatedRightViewer && (canUseRightPaneFolding || shouldUseDedicatedRightViewer)))
  );
  const activeRightMatchCount = shouldUseDedicatedRightViewer ? largeViewerMatchCount : rightMatches.length;
  const {
    activeLeftMatchCount,
    clearLeftHighlights,
    largeRawViewerMatches,
    leftRawHighlightRange,
    normalizedLeftMatchIndex,
    revealLeftRange,
    setLargeRawViewerMatches,
    setLeftSearchResults,
  } = useLeftPaneSearchResults({
    activeTabId,
    activeTabIdRef,
    largeRawViewerRef,
    leftEditorRef,
    leftMatches,
    leftMatchIndex,
    leftSearchTerm,
    setIsLeftSearchLoadingMore,
    setLeftMatches,
    setLeftSearchHasMore,
    setLeftSearchNextOffset,
    shouldUseDedicatedLeftViewer,
  });
  const focusErrorPane = useCallback(() => {
    if (shouldUseDedicatedLeftViewer) largeRawViewerRef.current?.focus();
    else leftEditorRef.current?.focus();
  }, [shouldUseDedicatedLeftViewer, largeRawViewerRef, leftEditorRef]);
  const { diagnosticsContext, leftPaneMetaText, normalizedRightMatchIndex, processingStageText, rightPaneMetaText } =
    useJsonToolDerivedState({
      ...{ activeDocumentMeta, activeLeftMatchCount, activeLocateFeedback, activePerformanceSnapshot },
      ...{ activeProcessingStage, activeRightMatchCount, activeRightNodeSelection, activeTab },
      ...{ canEnableLargeFileLocate, canUseRightPaneFolding, currentError, currentStructureStatus },
      ...{ importingFileName, isFormattingActiveTab, isLargeFileLocateEnabled, isLargeFileMode },
      ...{ leftSearchHasMore, leftSearchTerm, normalizedLeftMatchIndex },
      ...{ rightMatchIndex, rightSearchHasMore, rightSearchTerm },
      ...{ shouldUseDedicatedLeftViewer, shouldUseDedicatedRightViewer, usesLightweightLocate },
      t,
    });

  const { clearRightHighlights, logRightEditorState } = useRightEditorDiagnostics({
    activeTabIdRef,
    formattedTextByTabRef,
    largeFileLocateEnabledRef,
    largeModeRef,
    logEvent,
    rawTextByTabRef,
    rightDecorationIdsRef,
    rightEditorRef,
    structureStatusRef,
  });
  const { syncLeftModel, syncRightModel } = useJsonEditorModelSync({
    ...{ activeTabIdRef, largeModeRef, largeViewerDataByTab, largeViewerStatusByTab },
    ...{ leftEditorRef, leftViewStateByTabRef, logEvent, logRightEditorState },
    ...{ rawTextByTabRef, rightEditorRef, rightViewStateByTabRef, suppressLeftChangeRef },
  });

  const {
    getFormattedContent,
    getRawRevision,
    getTabContent,
    resetSearchState,
    setLargeFileLocateEnabled,
    setLargeRawViewerData,
    setLargeViewerData,
    setLargeViewerSearchResults,
    setLargeViewerStatus,
    setLocateFeedback,
    setProcessingStage,
    setRightNodeSelection,
    setStructureStatus,
    setTabLargeMode,
    updateFormattedContent,
    updateTabContent,
  } = useJsonToolStateSetters({
    activeTabIdRef,
    ...{ clearLeftHighlights, clearRightHighlights },
    ...{
      formattedTextByTabRef,
      largeFileLocateEnabledRef,
      largeModeRef,
      largeViewerMatches,
      rawRevisionByTabRef,
      rawTextByTabRef,
    },
    ...{ resetLeftSearchState, resetRightSearchPaging, resetRightSearchState },
    ...{ setDocumentMeta, setIsRightSearchLoadingMore, setLargeFileLocateEnabledState },
    ...{ setLargeRawViewerDataByTab, setLargeRawViewerMatches, setLargeViewerFoldStateByTab },
    ...{ setLargeViewerDataByTab, setLargeViewerMatchCount, setLargeViewerMatches, setLargeViewerStatusByTab },
    ...{ setLeftReplaceText, setLocateFeedbackByTab, setProcessingStageByTab, setRightNodeSelectionByTab },
    ...{ setRightSearchHasMore, setRightSearchNextOffset, setStructureStatusState, setTabLargeModeState },
    ...{ structureStatusRef, syncLeftModel, syncRightModel },
  });

  const { currentErrorLocation, handleLocateError } = useJsonErrorNavigation({
    activeTabId,
    rawRevision: activeDocumentMeta.rawRevision,
    error: currentError,
    location: errorLocationsByTab[activeTabId],
    getRawRevision,
    getTabContent,
    revealLeftRange,
    clearLeftHighlights,
    focusLeft: focusErrorPane,
  });

  const {
    beginImport,
    clearTabStructure,
    importJsonFile,
    importJsonText,
    queueFormat,
    queueFormatFromWorkerCache,
    queueRepair,
    queueFormatAfterEditSave,
    releaseTransientWorkerCaches,
    restoreWorkerTabCache,
    removeTabArtifacts,
    requestWorkerSearch,
    cancelWorkerSearch,
    requestWorkerLocate,
    requestWorkerEditJson,
    requestWorkerEditJsonResult,
    resetTabArtifacts,
    workerGeneration,
  } = useJsonFormattingWorker({
    ...{
      activeTabIdRef,
      largeModeRef,
      largeFileLocateEnabledRef,
      leftSearchWorkerRevisionRef,
      leftViewStateByTabRef,
      rightViewStateByTabRef,
    },
    ...{
      structureStatusRef,
      workerStructureEnabledRef,
      rawRevisionByTabRef,
      rawTextByTabRef,
      formattedTextByTabRef,
    },
    ...{ performanceSessionsRef, beginPerformanceSession, clearPerformanceState },
    ...{ logEvent, mutatePerformanceSession, syncPerformanceSnapshot },
    ...{ renameTab, removeTabState, setTabError, setTabWarning, setTabImporting, setTabFormatting },
    ...{ setTabLargeMode, setProcessingStage, setLocateFeedback, setRightNodeSelection, setStructureStatus },
    ...{ setLargeViewerData, setLargeRawViewerData, setLargeViewerStatus, setLargeViewerSearchResults },
    ...{ setLeftSearchResults, updateTabContent, updateFormattedContent },
    ...{ resetSearchState, revealLeftRange, clearLeftHighlights, clearRightHighlights },
  });

  useEffect(() => {
    // Re-run after a Worker restart even when the active document itself did not change.
    void workerGeneration;
    if (!activeTab) {
      return;
    }

    restoreWorkerTabCache({
      tabId: activeTab.id,
      rawText: activeRawText,
      rawRevision: activeDocumentMeta.rawRevision,
      formattedText: formattedValue,
      viewerData: activeLargeViewerData,
      enableDirectLocate: isLargeFileLocateEnabled,
    });
  }, [
    activeDocumentMeta.rawRevision,
    activeLargeViewerData,
    activeRawText,
    activeTab,
    formattedValue,
    isLargeFileLocateEnabled,
    restoreWorkerTabCache,
    workerGeneration,
  ]);

  const { pinActiveRightPath, selectRightPinnedPath, toggleRightFoldAtOffset } = useRightPaneNavigationActions({
    ...{ activeRightNodeSelection, activeTab, activeTabIdRef, getPinnedPath, largeViewerRef },
    ...{ pinRightPath, requestWorkerLocate, rightEditorRef, setRightNodeSelection, shouldUseDedicatedRightViewer },
  });

  useE2eTestBridge({
    activeTabIdRef,
    getFormattedContent,
    getTabContent,
    importJsonText,
  });

  const { handleImportDragEnter, handleImportDragLeave, handleImportDragOver, handleImportDrop, isDragImportActive } =
    useJsonImportDropZone({
      activeTab,
      importJsonFile,
      setTabError,
    });

  usePreserveActiveTabViewState({
    activeTabId,
    leftEditorRef,
    leftViewStateByTabRef,
    onDeactivateTab: releaseTransientWorkerCaches,
    previousActiveTabIdRef,
    rightEditorRef,
    rightViewStateByTabRef,
  });

  const closeEditJsonWithCacheRelease = () => {
    releaseTransientWorkerCaches(activeTabIdRef.current);
    closeEditJson();
  };

  useJsonEditorRuntimeEffects({
    ...{ activeDocumentMeta, activeLargeViewerData, activeLargeViewerStatus, activeTab, activeTabId, activeTabIdRef },
    ...{ formattedTextByTabRef, getTabContent, isBuildingDedicatedRightViewer, isLargeFileMode },
    ...{ logRightEditorState, shouldEnableRightPaneFolding },
    ...{ shouldUseDedicatedRightViewer, syncLeftModel, syncRightModel, wrapLongLines },
  });

  const { closeLeftFind, closeRightFind, openLeftFind, openRightFind } = useJsonToolSearchEffects({
    isTreeView: rightViewMode === 'tree',
    treeViewerRef,
    cancelWorkerSearch,
    rightMatches,
    rightSearchCache,
    ...{ activeDocumentMeta, activeLargeViewerData, activeTab, activeTabId },
    ...{ clearLeftHighlights, clearRightHighlights, getTabContent, isBuildingDedicatedRightViewer },
    ...{ largeRawViewerRef, largeViewerRef, leftEditorRef, leftSearchWorkerRevisionRef },
    ...{ leftSearchOptions, leftSearchTerm, rememberRightSearchTerm, requestWorkerSearch },
    ...{ resetLeftSearchState, resetRightSearchState, resetSearchState },
    ...{ rightDecorationIdsRef, rightEditorRef, rightMatchIndex, rightSearchOptions, rightSearchTerm },
    ...{ setIsLeftFindOpen, setIsLeftSearchLoadingMore, setIsRightFindOpen, setIsRightSearchLoadingMore },
    ...{ setLargeRawViewerMatches, setLargeViewerMatchCount, setLargeViewerMatches },
    ...{ setLeftMatches, setLeftSearchHasMore, setLeftSearchNextOffset },
    ...{ setRightMatches, setRightSearchHasMore, setRightSearchNextOffset },
    ...{ shouldUseDedicatedLeftViewer, shouldUseDedicatedRightViewer },
  });

  const refreshRightNodeHighlight = useRightNodeSelectionHighlight({
    editorRef: rightEditorRef,
    isDisabled: rightViewMode === 'tree' || shouldUseDedicatedRightViewer || isBuildingDedicatedRightViewer,
    selection: activeRightNodeSelection,
  });
  useDismissRightNodeSelection({
    activeTabId: activeTab?.id ?? null,
    hasSelection: Boolean(activeRightNodeSelection),
    onDismiss: (tabId) => setRightNodeSelection(tabId, null),
  });

  const {
    copyLeftEditorSelection,
    cutLeftEditorSelection,
    leftEditorContextMenu,
    pasteIntoLeftEditor,
    registerLeftEditorContextMenu,
    selectAllLeftEditorText,
    setLeftEditorContextMenu,
  } = useLeftEditorContextMenu({
    activeTab,
    beginPerformanceSession,
    leftEditorRef,
    setTabError,
  });

  const {
    applyRawUpdate,
    beginPastePerformanceSession,
    handleOpenAbout,
    handleOpenCompare,
    handleOpenDiagnosticsLog,
    handleToggleDarkMode,
  } = useJsonToolWorkspaceActions({
    beginPerformanceSession,
    setIsAboutOpen,
    setIsCompareOpen,
    setIsDarkMode,
    setIsDiagnosticsLogOpen,
    setTabLargeMode,
    updateTabContent,
  });

  const { handleLeftChange, handleLeftMount, replaceAllLeftText, replaceCurrentLargeLeftText } = useLeftEditorActions({
    ...{ activeTab, activeTabIdRef },
    beginPastePerformanceSession,
    ...{ getTabContent, largeRawViewerMatches, leftEditorRef, normalizedLeftMatchIndex, openLeftFind },
    rawTextByteLength: activeDocumentMeta.rawLength,
    ...{ queueFormat, registerLeftEditorContextMenu, renameTab },
    requestReplaceText: ({ tabId, text, textByteLength, searchTerm, searchOptions, replacement }) =>
      requestWorkerEditJson({
        tabId,
        operation: 'replace-text',
        text,
        textByteLength,
        searchTerm,
        searchOptions,
        replacement,
      }),
    ...{ resetSearchState, resetTabArtifacts, setTabError, setTabLargeMode },
    ...{ shouldUseDedicatedLeftViewer, suppressLeftChangeRef, syncLeftModel, updateTabContent },
  });

  const { handleFileSelection, handleImport } = useJsonImportActions({
    beginImport,
    activeTab,
    fileInputRef,
    importJsonFile,
    importJsonText,
    setProcessingStage,
    setTabError,
    setTabImporting,
  });

  const {
    handleClear,
    handleEscapeJson,
    handleFormat,
    handleLargeFileLocateToggle,
    handleOpenEditJson,
    handleRepairJson,
    handleUnescapeJson,
  } = useJsonToolContentActions({
    currentErrorLocation,
    ...{ activeDocumentMeta, activeTab, beginPerformanceSession, clearPerformanceState, clearTabStructure },
    ...{ getFormattedContent, getTabContent },
    ...{ largeModeRef, leftEditorRef, leftSearchWorkerRevisionRef, openDocumentEditSession },
    ...{
      queueFormat,
      queueFormatFromWorkerCache,
      queueRepair,
      renameTab,
      requestWorkerEditJson,
      requestWorkerEditJsonResult,
    },
    ...{ resetSearchState, resetTabArtifacts, setEditJsonBusyLabel },
    ...{
      setLargeFileLocateEnabled,
      setLargeRawViewerData,
      setLargeViewerData,
      setLargeViewerStatus,
      setProcessingStage,
      setStructureStatus,
      setTabError,
      setTabLargeMode,
      updateFormattedContent,
      updateTabContent,
    },
  });

  const { handleOpenEditNodeAtOffset, handleOpenUnescapedNodeAtOffset, readEditableNodeAtOffset } =
    useRightNodeEditOpeners({
      formattedTextByTabRef,
      openNodeEditSession,
      requestWorkerEditJson,
      setEditJsonBusyLabel,
      setTabError,
    });

  const {
    applyNodeMutationArtifacts,
    handleCopyEscapedJson,
    handleEscapeEditJsonContent,
    handleSaveEditJson,
    handleUnescapeEditJsonContent,
  } = useJsonEditActions({
    onTreeMutation: (tabId, mutation, rawRevision) => {
      treeStateCache.applyFavoriteMutation(tabId, mutation);
      if (activeTabIdRef.current === tabId) treeViewerRef.current?.prepareMutation(mutation, rawRevision);
    },
    activeTab,
    beginPerformanceSession,
    closeEditJson: closeEditJsonWithCacheRelease,
    editJsonSession,
    editJsonValueRef,
    ...{ getFormattedContent, getRawRevision, getTabContent, mutatePerformanceSession, queueFormatAfterEditSave },
    getLargeViewerData: (tabId) => largeViewerDataByTab[tabId] ?? null,
    ...{ requestWorkerEditJson, requestWorkerEditJsonResult, resetSearchState },
    ...{ setEditJsonBusyLabel, setEditJsonError, setLargeRawViewerData, setLargeViewerData },
    ...{ setLargeViewerStatus, setProcessingStage, setStructureStatus },
    ...{ setTabFormatting, setTabLargeMode, showCopyLiteralNotice },
    ...{ updateFormattedContent, updateTabContent, workerStructureEnabledRef },
  });

  const { applyRightNodeMutationAtOffset, copyNodeDetailAtOffset, copyValueAtOffset } = useRightNodeActions({
    onTreeMutation: (tabId: string, mutation: TreeMutation, rawRevision: number) => {
      treeStateCache.applyFavoriteMutation(tabId, mutation);
      if (activeTabIdRef.current === tabId) treeViewerRef.current?.prepareMutation(mutation, rawRevision);
    },
    applyNodeMutationArtifacts,
    applyRawUpdate,
    ...{
      getRawRevision,
      getTabContent,
      logEvent,
      queueFormatAfterEditSave,
      readEditableNodeAtOffset,
      requestWorkerEditJsonResult,
    },
    requestDeleteConfirmation: requestDeleteNode,
    requestRenameKey,
    ...{ resetSearchState, setEditJsonBusyLabel, setTabError },
  });

  const { addTab, closeTab, reopenTab, canReopenTab } = useJsonToolTabActions({
    restoreTabContent: async (tabId, snapshot) => {
      await importJsonText(tabId, snapshot.title, getUtf8ByteLength(snapshot.text), snapshot.text);
      renameTab(tabId, snapshot.title);
    },
    ...{ activeTabId, activeTabIdRef, formattedTextByTabRef, handleClear },
    ...{ initializeTabArtifacts, initializeTabState, largeFileLocateEnabledRef, largeModeRef },
    ...{ leftEditorRef, leftSearchWorkerRevisionRef, leftViewStateByTabRef, rawRevisionByTabRef, rawTextByTabRef },
    ...{ removeTabArtifacts, removeTabArtifactsState, rightEditorRef, rightViewStateByTabRef },
    ...{ setActiveTabId, setPerformanceByTab, setTabs, structureStatusRef, tabs, workerStructureEnabledRef },
  });

  const handleRightMount: OnMount = useRightEditorActions({
    onEditorReady: refreshRightNodeHighlight,
    onTextOffset: (tabId, offset) => {
      textAnchorRef.current = { documentKey: `${tabId}:${documentMetaByTab[tabId]?.formattedRevision}`, offset };
    },
    ...{ activeTabIdRef, applyRightNodeMutationAtOffset, copyNodeDetailAtOffset, copyValueAtOffset },
    ...{ formattedTextByTabRef, handleOpenEditNodeAtOffset, handleOpenUnescapedNodeAtOffset, largeModeRef },
    ...{ logRightEditorState, openRightFind, requestWorkerLocate, rightContextMenuOffsetByTabRef },
    ...{ rightEditorRef, rightViewStateByTabRef, setRightEditorContextMenu },
    ...{ structureStatusRef, syncRightModel, workerStructureEnabledRef, wrapLongLines },
  });

  useContextualFindShortcut({
    closeLeftFind,
    closeRightFind,
    isLeftFindOpen,
    isRightFindOpen,
    openLeftFind,
    openRightFind,
  });

  const {
    gotoNextLeft,
    gotoNextRight,
    gotoPrevLeft,
    gotoPrevRight,
    handleLeftSearchOptionsChange,
    handleLeftSearchTermChange,
    handleRightSearchOptionsChange,
    handleRightSearchTermChange,
    loadMoreLeftSearch,
    loadMoreRightSearch,
    replaceAllLeftMatches,
    replaceLeftMatch,
  } = useJsonPaneSearchActions({
    rightSearchCache,
    ...{ activeDocumentMeta, activeLeftMatchCount, activeRightMatchCount, activeTab },
    ...{ isBuildingDedicatedRightViewer, isLeftSearchLoadingMore, isRightSearchLoadingMore },
    ...{ leftEditorRef, leftMatches, leftReplaceText, leftSearchHasMore },
    ...{ leftSearchNextOffset, leftSearchOptions, leftSearchTerm, normalizedLeftMatchIndex },
    replaceCurrentLeftText: (searchTerm, searchOptions, replacement) => {
      void replaceCurrentLargeLeftText(searchTerm, searchOptions, replacement);
    },
    replaceAllLeftText: (searchTerm, searchOptions, replacement) => {
      void replaceAllLeftText(searchTerm, searchOptions, replacement);
    },
    ...{ requestWorkerSearch, resetLeftSearchPaging, resetRightSearchPaging, rightDecorationIdsRef },
    ...{ rightEditorRef, rightMatchIndex, rightMatches, rightSearchHasMore },
    ...{ rightSearchNextOffset, rightSearchOptions, rightSearchTerm },
    ...{ setIsLeftSearchLoadingMore, setIsRightSearchLoadingMore, setLargeViewerMatchCount },
    ...{ setLargeViewerMatches, setLeftMatchIndex, setLeftSearchOptions, setLeftSearchTerm },
    ...{ setRightMatchIndex, setRightMatches, setRightSearchHasMore, setRightSearchNextOffset },
    ...{ setRightSearchOptions, setRightSearchTerm, shouldUseDedicatedRightViewer },
  });

  if (!activeTab) {
    return null;
  }

  const workspaceProps = createJsonToolWorkspaceProps({
    rightViewMode,
    treeViewerRef,
    treeDocumentKey: `${activeTab.id}:${activeDocumentMeta.formattedRevision}`,
    treeRawRevision: activeDocumentMeta.formattedRawRevision,
    treeStateCache,
    viewNavigation,
    onViewNavigationConsumed: () => setViewNavigation(null),
    onTextOffset: (offset) => {
      textAnchorRef.current = { documentKey: `${activeTab.id}:${activeDocumentMeta.formattedRevision}`, offset };
    },
    onRightViewModeChange: (mode) => {
      if (mode === rightViewMode) return;
      const documentKey = `${activeTab.id}:${activeDocumentMeta.formattedRevision}`;
      const anchor = textAnchorRef.current;
      const selection = mode === 'text' ? treeViewerRef.current?.getSelectedOffset() : null;
      const textOffset = mode === 'tree' && anchor?.documentKey === documentKey ? anchor.offset : null;
      const navigation = selection
        ? { documentKey, mode, ...selection }
        : textOffset !== null
          ? { documentKey, mode, start: textOffset }
          : null;
      setViewNavigation(navigation);
      textAnchorRef.current = null;
      if (rightEditorRef.current) rightViewStateByTabRef.current[activeTab.id] = rightEditorRef.current.saveViewState();
      resetRightSearchState();
      clearRightHighlights();
      clearLeftHighlights();
      setRightEditorContextMenu(null);
      setRightNodeSelection(activeTab.id, null);
      setLocateFeedback(activeTab.id, null);
      setRightViewMode(mode);
      if (selection)
        setRightNodeSelection(activeTab.id, {
          path: selection.path,
          pathText: formatJsonPath(selection.path),
          startOffset: selection.start,
          endOffset: selection.end,
          updatedAt: Date.now(),
        });
    },
    onSelectTreeNode: (offset, end, path) => {
      if (!isLargeFileMode || isLargeFileLocateEnabled) requestWorkerLocate(activeTab.id, offset);
      else
        setRightNodeSelection(activeTab.id, {
          path,
          pathText: formatJsonPath(path),
          startOffset: offset,
          endOffset: end,
          updatedAt: Date.now(),
        });
    },
    duplicateWarning:
      warningsByTab[activeTabId]?.rawRevision === activeDocumentMeta.rawRevision && !currentError
        ? warningsByTab[activeTabId]
        : null,
    handleLocateDuplicate: () => {
      const warning = warningsByTab[activeTabId];
      if (warning?.rawRevision !== getRawRevision(activeTabId) || typeof warning.offset !== 'number') return;
      revealLeftRange(warning.offset, warning.offset + 1);
      focusErrorPane();
    },
    ...{ activeDocumentMeta, activeLargeRawViewerData, activeLargeViewerFoldState, activeLargeViewerData },
    ...{ activeLeftMatchCount, activePerformanceSnapshot, activeRawText, activeRightMatchCount },
    accentTheme,
    ...{ activeRightPinnedPathItems, activeRightSelectedRange },
    activeTab,
    activeTabId,
    ...{ addTab, reopenTab, canReopenTab, applyRightNodeMutationAtOffset },
    canCompareJson: tabs.length >= 2,
    ...{ canControlRightPaneFolding, canEditJson, canEnableLargeFileLocate },
    ...{ cancelMutationDialog, cancelRenaming, closeLeftFind, closeRightFind, closeTab },
    closeEditJson: closeEditJsonWithCacheRelease,
    ...{ confirmDeleteDialog, confirmRenameDialog },
    ...{ copyLeftEditorSelection, copyNodeDetailAtOffset, copyValueAtOffset, cutLeftEditorSelection },
    ...{ currentError, currentStructureStatus, diagnosticsContext },
    currentErrorLocation,
    handleLocateError,
    ...{ editJsonBusyLabel, editJsonError, editJsonSession, editJsonValueRef },
    editJsonErrorLocation,
    clearEditJsonError: () => setEditJsonError(null),
    ...{ finishRenaming, formattedValue, getTabContent },
    ...{ gotoNextLeft, gotoNextRight, gotoPrevLeft, gotoPrevRight },
    ...{ handleClear, handleCopyEscapedJson, handleEscapeEditJsonContent, handleEscapeJson },
    ...{ handleFormat, handleImport, handleLargeFileLocateToggle },
    ...{ handleLeftChange, handleLeftMount, handleLeftSearchOptionsChange, handleLeftSearchTermChange },
    handleOpenAbout,
    handleOpenCompare,
    handleOpenDiagnosticsLog,
    ...{ handleOpenEditJson, handleOpenEditNodeAtOffset, handleOpenUnescapedNodeAtOffset },
    ...{ handleRepairJson, handleRenamingChange, handleRightMount },
    ...{ handleRightSearchOptionsChange, handleRightSearchTermChange, handleSaveEditJson },
    handleToggleDarkMode,
    ...{ handleUnescapeEditJsonContent, handleUnescapeJson, hasCopiedLiteral, importingFileName },
    ...{ isAboutOpen, isArchitectureWarningDismissed, isBuildingDedicatedRightViewer, isCompareOpen },
    ...{ isDarkMode, isDiagnosticsLogOpen, isDragImportActive, isFormattingActiveTab, isImportingActiveTab },
    ...{ isLargeFileLocateEnabled, isLargeFileMode, isLeftFindOpen, isLeftSearchLoadingMore },
    ...{ isRightFindOpen, isRightSearchLoadingMore, language },
    ...{ largeRawViewerRef, largeViewerMatches, largeViewerRef, leftEditorContextMenu },
    ...{ leftPaneMetaText, leftRawHighlightRange, leftReplaceText },
    ...{ leftSearchHasMore, leftSearchOptions, leftSearchTerm },
    ...{ loadMoreLeftSearch, loadMoreRightSearch, normalizedLeftMatchIndex, normalizedRightMatchIndex },
    ...{ openRightFind, pasteIntoLeftEditor, performanceHistory, pinActiveRightPath, processingStageText },
    ...{ rememberRightSearchTerm, renamingTab, replaceAllLeftMatches, replaceLeftMatch, requestWorkerLocate },
    ...{ rightEditorContextMenu, rightEditorRef, rightMatchIndex, rightNodeMutationDialog, rightPaneMetaText },
    ...{ rightRecentSearches, rightSearchHasMore, rightSearchOptions, rightSearchTerm, runtimeInfo },
    ...{ selectAllLeftEditorText, selectRightPinnedPath },
    ...{ setActiveTabId, setIsAboutOpen, setIsArchitectureWarningDismissed, setIsCompareOpen },
    ...{ setAccentTheme, setIsDiagnosticsLogOpen, setIsRightFindOpen, setLanguage, setLargeViewerFoldStateByTab },
    ...{ setLargeViewerMatchCount, setLeftEditorContextMenu, setLeftReplaceText, setRightEditorContextMenu },
    ...{ setRightMatchIndex, setRightSearchTerm, setShowPerformancePanel, setWrapLongLines },
    ...{ shouldEnableRightPaneFolding, shouldUseDedicatedLeftViewer, shouldUseDedicatedRightViewer },
    ...{
      showPerformancePanel,
      startRenamingTab,
      t,
      tabs,
      toggleRightFoldAtOffset,
      usesLightweightLocate,
      wrapLongLines,
    },
  });

  return (
    <JsonToolAppView
      fileInputRef={fileInputRef}
      isDarkMode={isDarkMode}
      onDragEnter={handleImportDragEnter}
      onDragOver={handleImportDragOver}
      onDragLeave={handleImportDragLeave}
      onDrop={handleImportDrop}
      onFileSelection={handleFileSelection}
      shouldShowPerformancePanel={showPerformancePanel}
      workspaceProps={workspaceProps}
    />
  );
};

export default App;
