import type { MutableRefObject } from 'react';
import type {
  EditJsonWorkerOperation,
  EditJsonWorkerRequest,
  LargeJsonViewerData,
  LargeRawViewerData,
  ProcessingStage,
  StructureStatus,
  Tab,
  WorkerMessage,
} from '../types/jsonTool';
import { writeTextToClipboard } from '../utils/clipboard';
import {
  type JsonDocumentMetrics,
  resolveJsonDocumentMetrics,
  shouldUseLargeModeForMetrics,
} from '../utils/jsonDocumentMetrics';
import type { EditJsonSession } from './useJsonEditSession';
import type { PerformanceSession } from './useJsonPerformanceTracking';
import { applyJsonNodeMutationArtifacts } from './applyJsonNodeMutationArtifacts';
import { applyJsonTextPatch } from '../utils/jsonTextPatch';
import { JsonValidationError, type JsonErrorLocation } from '../utils/jsonErrorLocation';
import type { TreeMutation } from '../utils/jsonTreeMutationState';

type EditJsonTransformOperation = Extract<EditJsonWorkerOperation, 'escape-json' | 'unescape-json'>;

interface UseJsonEditActionsArgs {
  onTreeMutation?: (tabId: string, mutation: TreeMutation, rawRevision: number) => void;
  activeTab: Tab | null | undefined;
  beginPerformanceSession: (
    tabId: string,
    trigger: 'edit-save',
    label: string,
    fileSize: number | null,
    rawBytes: number,
    largeMode: boolean
  ) => void;
  closeEditJson: () => void;
  editJsonSession: EditJsonSession | null;
  editJsonValueRef: MutableRefObject<string>;
  getTabContent: (tabId: string) => string;
  getFormattedContent: (tabId: string) => string;
  getLargeViewerData: (tabId: string) => LargeJsonViewerData | null;
  getRawRevision: (tabId: string) => number;
  mutatePerformanceSession: (tabId: string, mutate: (session: PerformanceSession) => void, shouldLog?: boolean) => void;
  queueFormatAfterEditSave: (tabId: string, text: string, metrics?: JsonDocumentMetrics) => void;
  requestWorkerEditJson: (request: EditJsonWorkerRequest) => Promise<string>;
  requestWorkerEditJsonResult: (request: EditJsonWorkerRequest) => Promise<WorkerMessage>;
  resetSearchState: () => void;
  setEditJsonBusyLabel: (label: string | null) => void;
  setEditJsonError: (error: string | null, location?: JsonErrorLocation) => void;
  setLargeRawViewerData: (tabId: string, data: LargeRawViewerData | null) => void;
  setLargeViewerData: (tabId: string, data: LargeJsonViewerData | null) => void;
  setLargeViewerStatus: (tabId: string, status: 'idle' | 'building' | 'ready') => void;
  setProcessingStage: (tabId: string, stage: ProcessingStage) => void;
  setStructureStatus: (tabId: string, status: StructureStatus) => void;
  setTabFormatting: (tabId: string, formatting: boolean) => void;
  setTabLargeMode: (tabId: string, enabled: boolean) => void;
  showCopyLiteralNotice: () => void;
  updateFormattedContent: (
    tabId: string,
    content: string,
    syncModel?: boolean,
    byteLength?: number,
    rawByteLength?: number
  ) => void;
  updateTabContent: (tabId: string, content: string, syncModel?: boolean, byteLength?: number) => void;
  workerStructureEnabledRef: MutableRefObject<Record<string, boolean>>;
}

export function useJsonEditActions({
  onTreeMutation,
  activeTab,
  beginPerformanceSession,
  closeEditJson,
  editJsonSession,
  editJsonValueRef,
  getTabContent,
  getFormattedContent,
  getLargeViewerData,
  getRawRevision,
  mutatePerformanceSession,
  queueFormatAfterEditSave,
  requestWorkerEditJson,
  requestWorkerEditJsonResult,
  resetSearchState,
  setEditJsonBusyLabel,
  setEditJsonError,
  setLargeRawViewerData,
  setLargeViewerData,
  setLargeViewerStatus,
  setProcessingStage,
  setStructureStatus,
  setTabFormatting,
  setTabLargeMode,
  showCopyLiteralNotice,
  updateFormattedContent,
  updateTabContent,
  workerStructureEnabledRef,
}: UseJsonEditActionsArgs) {
  const applyNodeMutationArtifactsForTab = (
    tabId: string,
    result: WorkerMessage,
    largeMode: boolean,
    rawByteLength: number
  ) =>
    applyJsonNodeMutationArtifacts({
      formattedText: getFormattedContent(tabId),
      largeViewerData: getLargeViewerData(tabId),
      largeMode,
      mutatePerformanceSession,
      rawByteLength,
      result,
      setLargeRawViewerData,
      setLargeViewerData,
      setLargeViewerStatus,
      setProcessingStage,
      setStructureStatus,
      setTabFormatting,
      tabId,
      updateFormattedContent,
      workerStructureEnabledRef,
    });

  const handleSaveEditJson = async () => {
    if (!activeTab) {
      return;
    }

    const currentTabId = activeTab.id;
    const currentTabTitle = activeTab.title;
    const isNodeEdit = editJsonSession?.mode === 'node';
    setEditJsonBusyLabel(isNodeEdit ? '正在更新当前节点...' : '正在更新原始 JSON...');
    try {
      const original = getTabContent(currentTabId);
      const saveResult = await requestWorkerEditJsonResult({
        tabId: currentTabId,
        operation: isNodeEdit ? 'save-node' : 'save',
        text: editJsonValueRef.current,
        originalText: original,
        rawRevision: getRawRevision(currentTabId),
        reuseOriginalText: isNodeEdit,
        preserveRawText: !isNodeEdit && editJsonSession?.rawSource,
        path: editJsonSession?.path,
      });
      const updated =
        typeof saveResult.data === 'string' ? saveResult.data : applyJsonTextPatch(original, saveResult.rawPatch);
      if (typeof updated !== 'string') {
        throw new Error('JSON worker returned an empty result');
      }

      const metrics = resolveJsonDocumentMetrics(updated, saveResult.rawMetrics);
      if (isNodeEdit && editJsonSession?.path) {
        onTreeMutation?.(
          currentTabId,
          { kind: 'replace', path: editJsonSession.path },
          getRawRevision(currentTabId) + 1
        );
      }
      const largeMode = shouldUseLargeModeForMetrics(metrics);
      beginPerformanceSession(currentTabId, 'edit-save', currentTabTitle, null, metrics.textByteLength, largeMode);

      mutatePerformanceSession(currentTabId, (session) => {
        session.leftModelStartedAt = performance.now();
      });
      updateTabContent(currentTabId, updated, true, metrics.textByteLength);
      mutatePerformanceSession(currentTabId, (session) => {
        session.leftModelCompletedAt = performance.now();
      });
      setTabLargeMode(currentTabId, largeMode);
      setEditJsonError(null);
      closeEditJson();
      resetSearchState();

      const usedPatchedArtifacts =
        isNodeEdit && applyNodeMutationArtifactsForTab(currentTabId, saveResult, largeMode, metrics.textByteLength);
      if (!usedPatchedArtifacts) {
        queueFormatAfterEditSave(currentTabId, updated, metrics);
      }
    } catch (error) {
      const message = error instanceof Error ? `保存 JSON 失败：${error.message}` : '保存 JSON 失败';
      if (error instanceof JsonValidationError) {
        setEditJsonError(message, error.location);
      } else {
        setEditJsonError(message);
      }
      setEditJsonBusyLabel(null);
    }
  };

  const handleTransformEditJsonContent = async (
    operation: EditJsonTransformOperation,
    label: string,
    value: string
  ) => {
    if (!activeTab) {
      throw new Error('当前没有可编辑的 JSON');
    }

    if (!value.trim()) {
      const errorMessage = `没有可${label}的编辑内容`;
      setEditJsonError(errorMessage);
      throw new Error(errorMessage);
    }

    setEditJsonBusyLabel(`正在${label}编辑内容...`);
    try {
      const transformed = await requestWorkerEditJson({ tabId: activeTab.id, operation, text: value });
      editJsonValueRef.current = transformed;
      setEditJsonError(null);
      return transformed;
    } catch (error) {
      setEditJsonError(error instanceof Error ? `${label}编辑内容失败：${error.message}` : `${label}编辑内容失败`);
      throw error;
    } finally {
      setEditJsonBusyLabel(null);
    }
  };

  const handleUnescapeEditJsonContent = (value: string) =>
    handleTransformEditJsonContent('unescape-json', '反转义', value);

  const handleEscapeEditJsonContent = (value: string) => handleTransformEditJsonContent('escape-json', '转义', value);

  const handleCopyEscapedJson = async () => {
    if (!activeTab) {
      return;
    }

    setEditJsonBusyLabel('正在复制字符串字面量...');
    try {
      const literal = await requestWorkerEditJson({
        tabId: activeTab.id,
        operation: 'copy-literal',
        text: editJsonValueRef.current,
      });
      await writeTextToClipboard(literal);
      setEditJsonError(null);
      showCopyLiteralNotice();
    } catch (error) {
      setEditJsonError(error instanceof Error ? `复制字符串字面量失败：${error.message}` : '复制字符串字面量失败');
    } finally {
      setEditJsonBusyLabel(null);
    }
  };

  return {
    applyNodeMutationArtifacts: applyNodeMutationArtifactsForTab,
    handleCopyEscapedJson,
    handleEscapeEditJsonContent,
    handleSaveEditJson,
    handleUnescapeEditJsonContent,
  };
}
