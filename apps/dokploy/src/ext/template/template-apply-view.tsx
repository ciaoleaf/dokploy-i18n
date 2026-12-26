import { TRPCClientError } from "@trpc/client";
import { FileCode2, Pencil, Plus, RotateCcw, Settings2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { CodeEditor } from "~/components/shared/code-editor";
import { EmptyState, ListLoader } from "~/components/shared/list-states";
import { Button } from "~/components/ui/button";
import {
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "~/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { Textarea } from "~/components/ui/textarea";
import { useExtTranslation } from "~/ext/i18n";
import { cn } from "~/lib/utils";
import { api } from "~/utils/api";
import {
	detectEditorLanguage,
	isComposeFilePath,
	isSafePatchPath,
	normalizePatchPath,
	renderExtTemplate,
} from "./render";
import type { TemplateItem } from "./template-editor-view";

const DISABLE_COMPLETION = () => null;

const sanitizeServiceSlug = (raw: string) =>
	raw
		.trim()
		.toLowerCase()
		.replace(/[^a-z0-9_-]+/g, "-")
		.replace(/^-+|-+$/g, "") || "app";

interface TemplateApplyViewProps {
	entityId: string;
	entityType: "application" | "compose";
	entityName?: string;
	entityAppName?: string;
	existingPatches?: ReadonlyArray<{
		filePath: string;
		patchId: string;
		updatedAt: string | null;
	}>;
	templates: TemplateItem[];
	isLoadingTemplates: boolean;
	canManage: boolean;
	selectedTemplateId: string;
	onSelectTemplate: (templateId: string) => void;
	onOpenCreateTemplate: () => void;
	onEditTemplate: (template: TemplateItem) => void;
	onOpenManageTemplates: () => void;
	onClose: () => void;
}

export const TemplateApplyView = ({
	entityId,
	entityType,
	entityName,
	entityAppName,
	existingPatches,
	templates,
	isLoadingTemplates,
	canManage,
	selectedTemplateId,
	onSelectTemplate,
	onOpenCreateTemplate,
	onEditTemplate,
	onOpenManageTemplates,
	onClose,
}: TemplateApplyViewProps) => {
	const { t } = useExtTranslation();
	const utils = api.useUtils();
	const applyTemplate = api.extTemplate.applyToEntity.useMutation();

	const [applyTab, setApplyTab] = useState("params");
	const [targetFilePath, setTargetFilePath] = useState("");
	const [varValues, setVarValues] = useState<Record<string, string>>({});
	const [manualContent, setManualContent] = useState<string | null>(null);

	const selectedTemplate = useMemo(
		() => templates.find((item) => item.templateId === selectedTemplateId),
		[templates, selectedTemplateId],
	);

	useEffect(() => {
		if (!selectedTemplate) return;
		const nextValues: Record<string, string> = {};
		for (const item of selectedTemplate.variables ?? []) {
			nextValues[item.key] = item.defaultValue ?? "";
		}
		setTargetFilePath(selectedTemplate.filePath ?? "");
		setVarValues(nextValues);
		setManualContent(null);
		setApplyTab("params");
	}, [selectedTemplate?.templateId, selectedTemplate?.updatedAt]);

	const resolvedValues = useMemo(() => {
		const slug = sanitizeServiceSlug(entityName || "");
		return {
			...varValues,
			SERVICE_NAME: slug,
			APP_NAME: entityAppName || slug,
		};
	}, [varValues, entityName, entityAppName]);

	const normalizedTargetPath = normalizePatchPath(targetFilePath);
	const isTargetFilePathValid = isSafePatchPath(normalizedTargetPath);

	const renderedContent = useMemo(() => {
		if (!selectedTemplate) return "";
		return renderExtTemplate(selectedTemplate.content, resolvedValues, {
			filePath: normalizedTargetPath || selectedTemplate.filePath,
		});
	}, [selectedTemplate, resolvedValues, normalizedTargetPath]);

	const effectiveContent = manualContent ?? renderedContent;
	const hasManualContent = manualContent !== null;

	const existingPatch = existingPatches?.find(
		(item) => normalizePatchPath(item.filePath) === normalizedTargetPath,
	);
	const hasConflictingPatch = !!existingPatch;

	const templateVariables = selectedTemplate?.variables ?? [];
	const hasVariables = templateVariables.length > 0;
	const showTabs = !isLoadingTemplates && templates.length > 0 && hasVariables;
	const editorLanguage = detectEditorLanguage(
		normalizedTargetPath || selectedTemplate?.filePath || "",
	);
	const useComposeCompletion = isComposeFilePath(
		normalizedTargetPath || selectedTemplate?.filePath || "",
	);
	const trimmedPath = targetFilePath.trim();
	const showPathFormatError = trimmedPath.length > 0 && !isTargetFilePathValid;

	const handleApply = async () => {
		if (!selectedTemplate || !isTargetFilePathValid || !effectiveContent.trim())
			return;

		if (!existingPatches) return;
		if (
			existingPatch &&
			!window.confirm(
				t(
					"Overwrite the existing patch for {{path}}? Its enabled state will be preserved.",
					{ path: normalizedTargetPath },
				),
			)
		)
			return;
		try {
			const result = await applyTemplate.mutateAsync({
				entityId,
				entityType,
				templateId: selectedTemplate.templateId,
				filePath: normalizedTargetPath,
				content: effectiveContent,
				expectedPatch: existingPatch
					? {
							patchId: existingPatch.patchId,
							updatedAt: existingPatch.updatedAt,
						}
					: undefined,
			});
			toast.success(
				result.overwritten ? t("Patch overwritten") : t("Patch generated"),
			);
			await utils.patch.byEntityId.invalidate({
				id: entityId,
				type: entityType,
			});
			onClose();
		} catch (error) {
			if (error instanceof TRPCClientError && error.data?.code === "CONFLICT") {
				toast.error(t("Patch changed. Review it before applying again."));
				await utils.patch.byEntityId.invalidate({
					id: entityId,
					type: entityType,
				});
				return;
			}
			toast.error(
				error instanceof Error ? error.message : t("Failed to generate patch"),
			);
		}
	};

	const templateAndPathFields = (
		<div className="shrink-0 space-y-4">
			<div className="space-y-2">
				<div className="flex min-h-7 items-center justify-between gap-2">
					<Label>{t("Template")}</Label>
					{canManage && selectedTemplate && (
						<Button
							type="button"
							variant="ghost"
							size="xs"
							className="text-muted-foreground"
							onClick={() => onEditTemplate(selectedTemplate)}
						>
							<Pencil className="size-3" />
							{t("Edit")}
						</Button>
					)}
				</div>
				<Select value={selectedTemplateId} onValueChange={onSelectTemplate}>
					<SelectTrigger className="w-full">
						<SelectValue placeholder={t("Select template")}>
							{selectedTemplate?.name}
						</SelectValue>
					</SelectTrigger>
					<SelectContent>
						{templates.map((item) => (
							<SelectItem key={item.templateId} value={item.templateId}>
								<span className="flex w-full items-center justify-between gap-3">
									<span className="truncate">{item.name}</span>
									{item.filePath && (
										<span className="shrink-0 font-mono text-xs text-muted-foreground">
											{item.filePath}
										</span>
									)}
								</span>
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</div>

			<div className="space-y-2">
				<div className="flex min-h-7 items-center justify-between gap-2">
					<Label>{t("Target file path")}</Label>
					{!showPathFormatError && hasConflictingPatch && (
						<span className="text-xs text-muted-foreground">
							{t("Will overwrite existing patch")}
						</span>
					)}
				</div>
				<Input
					value={targetFilePath}
					onChange={(e) => setTargetFilePath(e.target.value)}
					aria-invalid={showPathFormatError}
					className="font-mono text-sm placeholder:font-sans"
					placeholder={t("e.g. docker-compose.yml, Dockerfile")}
				/>
				{showPathFormatError && (
					<p className="text-xs text-destructive">
						{t("Enter a valid relative path (no '..' or leading '/')")}
					</p>
				)}
			</div>
		</div>
	);

	const showPreviewHeader = !hasVariables || hasManualContent;

	const previewEditor = (
		<div className="flex min-h-[260px] flex-1 flex-col gap-2">
			{showPreviewHeader && (
				<div className="flex min-h-7 shrink-0 items-center justify-between gap-2">
					<div className="flex items-center gap-2">
						{!hasVariables && <Label>{t("Preview")}</Label>}
						{hasManualContent && (
							<span className="text-xs text-muted-foreground">
								{t("Edited")}
							</span>
						)}
					</div>
					{hasManualContent && (
						<Button
							type="button"
							variant="ghost"
							size="xs"
							className="text-muted-foreground"
							onClick={() => setManualContent(null)}
						>
							<RotateCcw className="size-3" />
							{t("Reset")}
						</Button>
					)}
				</div>
			)}
			<CodeEditor
				value={effectiveContent}
				onChange={(value) => setManualContent(value ?? "")}
				height="100%"
				className="h-full w-full"
				wrapperClassName="min-h-0 flex-1 overflow-hidden"
				language={editorLanguage}
				completionSource={useComposeCompletion ? undefined : DISABLE_COMPLETION}
				lineWrapping
			/>
		</div>
	);

	return (
		<>
			<DialogHeader
				className={cn("px-6 pt-6 pr-12", showTabs ? "pb-2" : "pb-4")}
			>
				<DialogTitle>
					{entityName
						? t("Generate patch from template · {{name}}", {
								name: entityName,
							})
						: t("Generate patch from template")}
				</DialogTitle>
			</DialogHeader>

			{isLoadingTemplates ? (
				<div className="flex-1 border-t px-6 py-5">
					<ListLoader rows={3} />
				</div>
			) : templates.length === 0 ? (
				<div className="flex flex-1 items-center justify-center border-t px-6 py-5">
					<EmptyState
						className="w-full"
						icon={FileCode2}
						title={t("No templates yet")}
						description={t(
							"Create a reusable patch template to generate files across services.",
						)}
						action={
							canManage && (
								<Button size="sm" onClick={onOpenCreateTemplate}>
									<Plus className="size-3.5" />
									{t("New template")}
								</Button>
							)
						}
					/>
				</div>
			) : !hasVariables ? (
				<div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto border-t px-6 py-5">
					{templateAndPathFields}
					<div className="flex min-h-0 flex-1 flex-col border-t pt-5">
						{previewEditor}
					</div>
				</div>
			) : (
				<Tabs
					value={applyTab}
					onValueChange={setApplyTab}
					className="flex min-h-0 flex-1 flex-col gap-0"
				>
					<div className="border-b px-6">
						<TabsList variant="line" className="gap-4 px-0">
							<TabsTrigger value="params" className="px-1">
								{t("Configure")}
							</TabsTrigger>
							<TabsTrigger value="preview" className="px-1">
								{t("Preview")}
								{hasManualContent && (
									<span
										className="size-1.5 rounded-full bg-primary"
										aria-hidden
									/>
								)}
							</TabsTrigger>
						</TabsList>
					</div>

					<TabsContent
						value="params"
						className="mt-0 min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5"
					>
						{templateAndPathFields}

						<div className="grid grid-cols-1 gap-x-6 gap-y-4 border-t pt-5 sm:grid-cols-2">
							{templateVariables.map((variable) => (
								<div
									key={variable.key}
									className={cn(
										"space-y-2",
										variable.multiline && "sm:col-span-2",
									)}
								>
									<Label>{variable.label}</Label>
									{variable.multiline ? (
										<Textarea
											value={varValues[variable.key] ?? ""}
											onChange={(e) => {
												setVarValues((prev) => ({
													...prev,
													[variable.key]: e.target.value,
												}));
												setManualContent(null);
											}}
											rows={3}
											className="font-mono text-sm placeholder:font-sans"
											placeholder={variable.placeholder || undefined}
										/>
									) : (
										<Input
											value={varValues[variable.key] ?? ""}
											onChange={(e) => {
												setVarValues((prev) => ({
													...prev,
													[variable.key]: e.target.value,
												}));
												setManualContent(null);
											}}
											className="font-mono text-sm placeholder:font-sans"
											placeholder={variable.placeholder || undefined}
										/>
									)}
									{variable.description && (
										<p className="text-xs text-muted-foreground">
											{variable.description}
										</p>
									)}
								</div>
							))}
						</div>
					</TabsContent>

					<TabsContent
						value="preview"
						className="mt-0 flex min-h-0 flex-1 flex-col overflow-y-auto px-6 py-5"
					>
						{previewEditor}
					</TabsContent>
				</Tabs>
			)}

			<DialogFooter className="border-t px-6 py-4 sm:items-center sm:justify-between">
				<div>
					{canManage && (
						<Button
							type="button"
							variant="ghost"
							className="text-muted-foreground"
							onClick={onOpenManageTemplates}
						>
							<Settings2 className="size-4" />
							{t("Manage templates")}
						</Button>
					)}
				</div>
				<div className="flex items-center justify-end gap-2">
					<Button type="button" variant="secondary" onClick={onClose}>
						{t("Cancel")}
					</Button>
					{templates.length > 0 && (
						<Button
							type="button"
							onClick={handleApply}
							isLoading={applyTemplate.isPending}
							disabled={
								!existingPatches ||
								!selectedTemplate ||
								!isTargetFilePathValid ||
								!effectiveContent.trim()
							}
						>
							{hasConflictingPatch ? t("Overwrite patch") : t("Generate patch")}
						</Button>
					)}
				</div>
			</DialogFooter>
		</>
	);
};
