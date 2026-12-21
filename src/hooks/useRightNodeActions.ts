import { useCallback } from 'react';
import type { EditJsonWorkerRequest, JsonEditPath, WorkerMessage } from '../types/jsonTool';
import { formatJsonPath } from '../utils/jsonPath';
import { writeTextToClipboard } from '../utils/clipboard';
import { getJsonLiteralDetails, type EditableNodePayload } from '../utils/jsonEditNodePayload';
import { type JsonDocumentMetrics, shouldUseLargeModeForMetrics } from '../utils/jsonDocumentMetrics';
import { applyJsonTextPatch } from '../utils/jsonTextPatch';
import type { TreeMutation } from '../utils/jsonTreeMutationState';

type CopyNodeDetailMode = 'path' | 'key' | 'compact-json' | 'formatted-json';
type RightNodeMutationOperation = 'delete-node' | 'rename-node-key';

interface UseRightNodeActionsArgs {
  onTreeMutation?: (tabId: string, mutation: TreeMutation, rawRevision: number) => void;
  applyNodeMutationArtifacts: (
    tabId: string,
    result: WorkerMessage,
    largeMode: boolean,
    rawByteLength: number
  ) => boolean;
  applyRawUpdate: (tabId: string, updated: string) => JsonDocumentMetrics;
  getTabContent: (tabId: string) => string;
  getRawRevision: (tabId: string) => number;
  logEvent: (event: string, payload?: Record<string, unknown>) => void;
  queueFormatAfterEditSave: (tabId: string, text: string, metrics?: JsonDocumentMetrics) => void;
  readEditableNodeAtOffset: (
    tabId: string,
    offset: number,
    preferCachedText: boolean,
    invalidMessage: string
  ) => Promise<EditableNodePayload>;
  requestWorkerEditJsonResult: (
    request: EditJsonWorkerRequest & { operation: RightNodeMutationOperation }
  ) => Promise<WorkerMessage>;
  requestDeleteConfirmation: (path: JsonEditPath, preview: string) => Promise<boolean>;
  requestRenameKey: (path: JsonEditPath, currentKey: string) => Promise<string | null>;
  resetSearchState: () => void;
  setEditJsonBusyLabel: (label: string | null) => void;
  setTabError: (tabId: string, error: string | null) => void;
}

const copyLabels: Record<CopyNodeDetailMode, string> = {
  path: 'JSON Path',
  key: 'key',
  'compact-json': '压缩 JSON',
  'formatted-json': '格式化 JSON',
};

export function getJsonValueClipboardText(jsonLiteral: string) {
  return getJsonLiteralDetails(jsonLiteral).clipboardValue;
}

export function useRightNodeActions({
  onTreeMutation,
  applyNodeMutationArtifacts,
  applyRawUpdate,
  getTabContent,
  getRawRevision,
  logEvent,
  queueFormatAfterEditSave,
  readEditableNodeAtOffset,
  requestWorkerEditJsonResult,
  requestDeleteConfirmation,
  requestRenameKey,
  resetSearchState,
  setEditJsonBusyLabel,
  setTabError,
}: UseRightNodeActionsArgs) {
  const copyValueAtOffset = useCallback(
    async (tabId: string, offset: number, preferCachedText = false) => {
      try {
        const parsed = await readEditableNodeAtOffset(tabId, offset, preferCachedText, '未找到可复制的 JSON 值');
        const valueToCopy = getJsonLiteralDetails(parsed.value).clipboardValue;
        await writeTextToClipboard(valueToCopy);
        setTabError(tabId, null);
        logEvent('copy-value-success', {
          tabId,
          offset,
          copiedLength: valueToCopy.length,
          preferCachedText,
          viaDesktopClipboard: Boolean(window.electronAPI?.writeClipboardText),
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        setTabError(tabId, `复制值失败：${message}`);
        logEvent('copy-value-failed', {
          tabId,
          offset,
          preferCachedText,
          error: message,
        });
      }
    },
    [logEvent, readEditableNodeAtOffset, setTabError]
  );

  const copyNodeDetailAtOffset = useCallback(
    async (tabId: string, offset: number, preferCachedText: boolean, mode: CopyNodeDetailMode) => {
      try {
        const parsed = await readEditableNodeAtOffset(
          tabId,
          offset,
          preferCachedText,
          `当前节点无法复制${copyLabels[mode]}`
        );
        const textToCopy = (() => {
          if (mode === 'path') {
            return formatJsonPath(parsed.path);
          }

          if (mode === 'key') {
            const key = parsed.path[parsed.path.length - 1];
            if (key === undefined) {
              throw new Error('根节点没有 key');
            }
            return String(key);
          }

          const details = getJsonLiteralDetails(parsed.value);
          return mode === 'compact-json' ? details.compactJson : details.formattedJson;
        })();

        await writeTextToClipboard(textToCopy);
        setTabError(tabId, null);
        logEvent('copy-node-detail-success', {
          tabId,
          offset,
          mode,
          copiedLength: textToCopy.length,
          preferCachedText,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        setTabError(tabId, `复制${copyLabels[mode]}失败：${message}`);
        logEvent('copy-node-detail-failed', {
          tabId,
          offset,
          mode,
          preferCachedText,
          error: message,
        });
      }
    },
    [logEvent, readEditableNodeAtOffset, setTabError]
  );

  const applyRightNodeMutationAtOffset = useCallback(
    async (tabId: string, offset: number, preferCachedText: boolean, operation: RightNodeMutationOperation) => {
      const isDelete = operation === 'delete-node';
      setEditJsonBusyLabel(isDelete ? '正在删除当前节点...' : '正在重命名当前 key...');
      try {
        const parsed = await readEditableNodeAtOffset(
          tabId,
          offset,
          preferCachedText,
          isDelete ? '当前节点无法删除' : '当前 key 无法重命名'
        );

        if (parsed.path.length === 0) {
          throw new Error(isDelete ? '不能删除根节点' : '根节点没有 key');
        }

        let workerText = '';
        if (isDelete) {
          const confirmed = await requestDeleteConfirmation(parsed.path, parsed.value);
          if (!confirmed) {
            return;
          }
        } else {
          const currentKey = parsed.path[parsed.path.length - 1];
          if (typeof currentKey !== 'string') {
            throw new Error('只有对象 key 可以重命名');
          }

          const nextKey = await requestRenameKey(parsed.path, currentKey);
          if (nextKey === null) {
            return;
          }
          workerText = nextKey;
        }

        const original = getTabContent(tabId);
        const mutationResult = await requestWorkerEditJsonResult({
          tabId,
          operation,
          text: workerText,
          originalText: original,
          rawRevision: getRawRevision(tabId),
          reuseOriginalText: true,
          path: parsed.path,
        });
        const updated =
          typeof mutationResult.data === 'string'
            ? mutationResult.data
            : applyJsonTextPatch(original, mutationResult.rawPatch);
        if (typeof updated !== 'string') {
          throw new Error('JSON worker returned an empty result');
        }

        onTreeMutation?.(
          tabId,
          isDelete ? { kind: 'delete', path: parsed.path } : { kind: 'rename', path: parsed.path, key: workerText },
          getRawRevision(tabId) + 1
        );
        const metrics = applyRawUpdate(tabId, updated);
        resetSearchState();
        const usedPatchedArtifacts = applyNodeMutationArtifacts(
          tabId,
          mutationResult,
          shouldUseLargeModeForMetrics(metrics),
          metrics.textByteLength
        );
        if (!usedPatchedArtifacts) {
          queueFormatAfterEditSave(tabId, updated, metrics);
        }
        setTabError(tabId, null);
        logEvent('right-node-mutation-success', {
          tabId,
          offset,
          operation,
          path: parsed.path,
          rawLength: updated.length,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        setTabError(tabId, isDelete ? `删除当前节点失败：${message}` : `重命名 key 失败：${message}`);
        logEvent('right-node-mutation-failed', {
          tabId,
          offset,
          operation,
          preferCachedText,
          error: message,
        });
      } finally {
        setEditJsonBusyLabel(null);
      }
    },
    [
      applyRawUpdate,
      applyNodeMutationArtifacts,
      getRawRevision,
      getTabContent,
      logEvent,
      onTreeMutation,
      queueFormatAfterEditSave,
      readEditableNodeAtOffset,
      requestWorkerEditJsonResult,
      requestDeleteConfirmation,
      requestRenameKey,
      resetSearchState,
      setEditJsonBusyLabel,
      setTabError,
    ]
  );

  return {
    applyRightNodeMutationAtOffset,
    copyNodeDetailAtOffset,
    copyValueAtOffset,
  };
}
