import { EXT_VARIABLE_KEY } from "@dokploy/server/ext/shared";
import {
	ArrowDown,
	ArrowLeft,
	ArrowUp,
	ChevronDown,
	ChevronRight,
	FileCode2,
	Pencil,
	Plus,
	SlidersHorizontal,
	Trash2,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { CodeEditor } from "~/components/shared/code-editor";
import { DialogAction } from "~/components/shared/dialog-action";
import { EmptyState, Row, RowList } from "~/components/shared/list-states";
import { Button } from "~/components/ui/button";
import {
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Switch } from "~/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { Textarea } from "~/components/ui/textarea";
import { useExtTranslation } from "~/ext/i18n";
import { cn } from "~/lib/utils";
import { api } from "~/utils/api";
import {
	detectEditorLanguage,
	extractTemplateVariables,
	isComposeFilePath,
	isSafePatchPath,
	normalizePatchPath,
	renderExtTemplate,
} from "./render";

const DISABLE_COMPLETION = () => null;

interface TemplateVariableDraft {
	key: string;
	label: string;
	description: string;
	defaultValue: string;
	placeholder: string;
	multiline: boolean;
}

export interface TemplateItem {
	templateId: string;
	name: string;
	filePath: string;
	content: string;
	variables?: TemplateVariableDraft[] | null;
	updatedAt?: string;
}

interface ManageListProps {
	templates: TemplateItem[];
	canDelete: boolean;
	onBack: () => void;
	onCreate: () => void;
	onEdit: (template: TemplateItem) => void;
	onDelete: (templateId: string) => void;
}

export const TemplateManageListView = ({
	templates,
	canDelete,
	onBack,
	onCreate,
	onEdit,
	onDelete,
}: ManageListProps) => {
	const { t } = useExtTranslation();

	return (
		<>
			<DialogHeader className="border-b px-6 pt-5 pb-4 pr-12">
				<div className="flex items-center gap-2">
					<Button
						type="button"
						variant="ghost"
						size="icon-sm"
						className="-ml-2 size-8 shrink-0 text-muted-foreground"
						onClick={onBack}
						aria-label={t("Back")}
					>
						<ArrowLeft className="size-4" />
					</Button>
					<DialogTitle>{t("Manage templates")}</DialogTitle>
				</div>
			</DialogHeader>

			<div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
				{templates.length === 0 ? (
					<EmptyState
						icon={FileCode2}
						title={t("No templates yet")}
						description={t(
							"Create a reusable patch template to generate files across services.",
						)}
						action={
							<Button size="sm" onClick={onCreate}>
								<Plus className="size-3.5" />
								{t("New template")}
							</Button>
						}
					/>
				) : (
					<RowList>
						{templates.map((item) => (
							<Row
								key={item.templateId}
								title={
									<>
										<span className="truncate font-medium">{item.name}</span>
										{(item.variables?.length ?? 0) > 0 && (
											<span className="shrink-0 text-xs font-normal text-muted-foreground">
												{t("{{count}} params", {
													count: String(item.variables?.length ?? 0),
												})}
											</span>
										)}
									</>
								}
								meta={
									item.filePath ? (
										<span className="font-mono">{item.filePath}</span>
									) : undefined
								}
								actions={
									<>
										<Button
											type="button"
											variant="ghost"
											size="icon-sm"
											className="text-muted-foreground"
											onClick={() => onEdit(item)}
											aria-label={t("Edit template")}
										>
											<Pencil className="size-3.5" />
										</Button>
										{canDelete && (
											<DialogAction
												title={t("Delete template")}
												description={t(
													"Services already configured from this template will not be affected.",
												)}
												type="destructive"
												onClick={() => onDelete(item.templateId)}
											>
												<Button
													type="button"
													variant="ghost"
													size="icon-sm"
													className="text-muted-foreground hover:text-destructive"
													aria-label={t("Delete template")}
												>
													<Trash2 className="size-3.5" />
												</Button>
											</DialogAction>
										)}
									</>
								}
							/>
						))}
					</RowList>
				)}
			</div>

			<DialogFooter className="border-t px-6 py-4">
				<Button type="button" onClick={onCreate}>
					<Plus className="size-4" />
					{t("New template")}
				</Button>
			</DialogFooter>
		</>
	);
};

interface TemplateEditViewProps {
	initialTemplate: TemplateItem | null;
	onBack: () => void;
	onSaved: (templateId: string) => void;
}

const toVariableDrafts = (
	variables?: TemplateVariableDraft[] | null,
): TemplateVariableDraft[] =>
	(variables ?? []).map((item) => ({
		key: item.key,
		label: item.label,
		description: item.description ?? "",
		defaultValue: item.defaultValue ?? "",
		placeholder: item.placeholder ?? "",
		multiline: Boolean(item.multiline),
	}));

export const TemplateEditView = ({
	initialTemplate,
	onBack,
	onSaved,
}: TemplateEditViewProps) => {
	const { t } = useExtTranslation();
	const utils = api.useUtils();
	const upsertTemplate = api.extTemplate.upsert.useMutation();

	const isEditing = Boolean(initialTemplate?.templateId);
	const [editTab, setEditTab] = useState("content");
	const [expandedVarIdx, setExpandedVarIdx] = useState<number | null>(null);
	const [name, setName] = useState(initialTemplate?.name ?? "");
	const [filePath, setFilePath] = useState(initialTemplate?.filePath ?? "");
	const [content, setContent] = useState(initialTemplate?.content ?? "");
	const [variables, setVariables] = useState<TemplateVariableDraft[]>(() =>
		toVariableDrafts(initialTemplate?.variables),
	);

	const normalizedFilePath = normalizePatchPath(filePath);
	const filePathInvalid =
		normalizedFilePath.length > 0 && !isSafePatchPath(normalizedFilePath);
	const editorLanguage = detectEditorLanguage(normalizedFilePath);
	const useComposeCompletion = isComposeFilePath(normalizedFilePath);

	const referencedKeys = useMemo(
		() => extractTemplateVariables(content),
		[content],
	);
	const referencedKeySet = useMemo(
		() => new Set(referencedKeys),
		[referencedKeys],
	);

	const keyCounts = new Map<string, number>();
	for (const item of variables) {
		const trimmed = item.key.trim();
		if (trimmed) keyCounts.set(trimmed, (keyCounts.get(trimmed) ?? 0) + 1);
	}

	const missingKeys = referencedKeys.filter((key) => !keyCounts.has(key));

	const invalidVarCount = variables.filter((item) => {
		const trimmedKey = item.key.trim();
		return (
			!trimmedKey ||
			!EXT_VARIABLE_KEY.test(trimmedKey) ||
			(keyCounts.get(trimmedKey) ?? 0) > 1 ||
			!item.label.trim()
		);
	}).length;

	const canSave = Boolean(
		name.trim() && content.trim() && invalidVarCount === 0 && !filePathInvalid,
	);

	const previewRendered = useMemo(() => {
		const values: Record<string, string> = {
			SERVICE_NAME: "my-service",
			APP_NAME: "my-service",
		};
		for (const item of variables) {
			const trimmedKey = item.key.trim();
			if (trimmedKey) {
				values[trimmedKey] = item.defaultValue ?? "";
			}
		}
		return renderExtTemplate(content, values, {
			filePath: normalizedFilePath,
		});
	}, [content, variables, normalizedFilePath]);

	const handleAddVariable = () => {
		const nextIndex = variables.length;
		setVariables((prev) => [
			...prev,
			{
				key: "",
				label: "",
				description: "",
				defaultValue: "",
				placeholder: "",
				multiline: false,
			},
		]);
		setExpandedVarIdx(nextIndex);
	};

	const handleAddDetectedVariables = (keys: string[]) => {
		const firstNewIndex = variables.length;
		setVariables((prev) => [
			...prev,
			...keys.map((key) => ({
				key,
				label: key,
				description: "",
				defaultValue: "",
				placeholder: "",
				multiline: false,
			})),
		]);
		setExpandedVarIdx(firstNewIndex);
	};

	const handleUpdateVariable = (
		index: number,
		patchData: Partial<TemplateVariableDraft>,
	) => {
		setVariables((prev) =>
			prev.map((item, idx) =>
				idx === index ? { ...item, ...patchData } : item,
			),
		);
	};

	const handleRemoveVariable = (index: number) => {
		setVariables((prev) => prev.filter((_, i) => i !== index));
		setExpandedVarIdx((prev) => {
			if (prev === null || prev === index) return null;
			return prev > index ? prev - 1 : prev;
		});
	};

	const handleMoveVariable = (index: number, direction: -1 | 1) => {
		const targetIndex = index + direction;
		if (targetIndex < 0 || targetIndex >= variables.length) return;
		setVariables((prev) => {
			const next = [...prev];
			const [moved] = next.splice(index, 1);
			if (!moved) return prev;
			next.splice(targetIndex, 0, moved);
			return next;
		});
		setExpandedVarIdx((prev) => {
			if (prev === index) return targetIndex;
			if (prev === targetIndex) return index;
			return prev;
		});
	};

	const handleSave = async () => {
		if (!canSave) return;
		try {
			const saved = await upsertTemplate.mutateAsync({
				templateId: initialTemplate?.templateId,
				name: name.trim(),
				filePath: normalizedFilePath,
				content,
				variables: variables.map((item) => ({
					key: item.key.trim(),
					label: item.label.trim(),
					description: item.description.trim(),
					defaultValue: item.defaultValue,
					placeholder: item.placeholder.trim(),
					multiline: item.multiline,
				})),
			});
			toast.success(t("Template saved"));
			await utils.extTemplate.list.invalidate();
			onSaved(saved.templateId);
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : t("Failed to save template"),
			);
		}
	};

	return (
		<>
			<DialogHeader className="px-6 pt-5 pb-2 pr-12">
				<div className="flex items-center gap-2">
					<Button
						type="button"
						variant="ghost"
						size="icon-sm"
						className="-ml-2 size-8 shrink-0 text-muted-foreground"
						onClick={onBack}
						aria-label={t("Back")}
					>
						<ArrowLeft className="size-4" />
					</Button>
					<DialogTitle>
						{isEditing ? t("Edit template") : t("New template")}
					</DialogTitle>
				</div>
			</DialogHeader>

			<Tabs
				value={editTab}
				onValueChange={setEditTab}
				className="flex min-h-0 flex-1 flex-col gap-0"
			>
				<div className="border-b px-6">
					<TabsList variant="line" className="gap-4 px-0">
						<TabsTrigger value="content" className="px-1">
							{t("Content")}
						</TabsTrigger>
						<TabsTrigger value="variables" className="px-1">
							{t("Variables")}
							{variables.length > 0 && (
								<span
									className={cn(
										"ml-1 text-xs tabular-nums",
										invalidVarCount > 0
											? "text-destructive"
											: "text-muted-foreground",
									)}
								>
									{variables.length}
								</span>
							)}
						</TabsTrigger>
						<TabsTrigger value="preview" className="px-1">
							{t("Preview")}
						</TabsTrigger>
					</TabsList>
				</div>

				<TabsContent
					value="content"
					className="mt-0 flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-6 py-5"
				>
					<div className="grid shrink-0 grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
						<div className="space-y-2">
							<Label>{t("Template name")}</Label>
							<Input
								value={name}
								onChange={(e) => setName(e.target.value)}
								placeholder={t("e.g. Java Spring Boot, Nginx reverse proxy")}
							/>
						</div>
						<div className="space-y-2">
							<Label>{t("Default file path")}</Label>
							<Input
								value={filePath}
								onChange={(e) => setFilePath(e.target.value)}
								aria-invalid={filePathInvalid}
								className="font-mono text-sm placeholder:font-sans"
								placeholder={t("Optional, e.g. docker-compose.yml, Dockerfile")}
							/>
							{filePathInvalid && (
								<p className="text-xs text-destructive">
									{t("Enter a valid relative path (no '..' or leading '/')")}
								</p>
							)}
						</div>
					</div>

					<div className="flex min-h-[260px] flex-1 flex-col gap-2">
						<div className="flex items-center justify-between gap-2">
							<Label>{t("Template content")}</Label>
							<span className="font-mono text-xs text-muted-foreground">
								{"{{SERVICE_NAME}} / {{APP_NAME}}"}
							</span>
						</div>
						<CodeEditor
							value={content}
							onChange={(value) => setContent(value ?? "")}
							height="100%"
							className="h-full w-full"
							wrapperClassName="min-h-0 flex-1 overflow-hidden"
							language={editorLanguage}
							completionSource={
								useComposeCompletion ? undefined : DISABLE_COMPLETION
							}
							lineWrapping
						/>
					</div>
				</TabsContent>

				<TabsContent
					value="variables"
					className="mt-0 min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5"
				>
					<div className="flex items-center justify-between gap-4">
						<p className="text-xs text-muted-foreground">
							{t(
								"Reference variables via {{KEY}} or {{#KEY}}...{{/KEY}}; empty values in YAML omit the line automatically.",
							)}
						</p>
						<Button
							type="button"
							size="sm"
							variant="outline"
							className="shrink-0"
							onClick={handleAddVariable}
						>
							<Plus className="size-3.5" />
							{t("Add variable")}
						</Button>
					</div>

					{missingKeys.length > 0 && (
						<div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/40 px-3.5 py-2.5 text-xs">
							<div className="min-w-0 text-muted-foreground">
								<span>{t("Undefined variables detected:")} </span>
								<span className="font-mono text-foreground">
									{missingKeys.join(", ")}
								</span>
							</div>
							<Button
								type="button"
								size="sm"
								variant="outline"
								className="shrink-0"
								onClick={() => handleAddDetectedVariables(missingKeys)}
							>
								<Plus className="size-3" />
								{t("Add all")}
							</Button>
						</div>
					)}

					{variables.length === 0 ? (
						<EmptyState
							icon={SlidersHorizontal}
							title={t("No variables yet")}
							description={t(
								"Add variables to expose form inputs when applying this template.",
							)}
						/>
					) : (
						<div className="divide-y divide-border overflow-hidden rounded-lg border border-border">
							{variables.map((item, idx) => {
								const trimmedKey = item.key.trim();
								const keyMissing = !trimmedKey;
								const keyFormatInvalid =
									!keyMissing && !EXT_VARIABLE_KEY.test(trimmedKey);
								const keyDuplicate =
									!keyMissing && (keyCounts.get(trimmedKey) ?? 0) > 1;
								const keyHasError =
									keyMissing || keyFormatInvalid || keyDuplicate;
								const labelMissing = !item.label.trim();
								const hasError = keyHasError || labelMissing;
								const isUnused =
									!keyHasError && !referencedKeySet.has(trimmedKey);
								const isExpanded = expandedVarIdx === idx;

								return (
									<div key={idx}>
										<div className="flex items-center justify-between gap-3 px-4 py-2 transition-colors hover:bg-muted">
											<button
												type="button"
												onClick={() =>
													setExpandedVarIdx(isExpanded ? null : idx)
												}
												aria-expanded={isExpanded}
												className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-sm py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
											>
												{isExpanded ? (
													<ChevronDown className="size-4 shrink-0 text-muted-foreground" />
												) : (
													<ChevronRight className="size-4 shrink-0 text-muted-foreground" />
												)}
												<span
													className={cn(
														"truncate text-sm font-medium",
														hasError && "text-destructive",
													)}
												>
													{item.label.trim() || t("Untitled variable")}
												</span>
												<span className="shrink-0 font-mono text-xs text-muted-foreground">
													{trimmedKey ? `{{${trimmedKey}}}` : "{{KEY}}"}
												</span>
												{hasError && !isExpanded && (
													<span className="shrink-0 text-xs text-destructive">
														{keyDuplicate
															? t("Duplicate variable name")
															: keyFormatInvalid
																? t("Invalid variable name")
																: t("Incomplete")}
													</span>
												)}
												{!hasError && isUnused && (
													<span className="shrink-0 text-xs text-muted-foreground">
														{t("Unused")}
													</span>
												)}
											</button>

											<div className="flex shrink-0 items-center gap-2">
												{!hasError && !isUnused && item.defaultValue && (
													<span className="hidden max-w-[160px] truncate font-mono text-xs text-muted-foreground sm:inline">
														{item.defaultValue}
													</span>
												)}
												<div className="flex items-center gap-0.5">
													{variables.length > 1 && (
														<>
															<Button
																type="button"
																variant="ghost"
																size="icon-sm"
																disabled={idx === 0}
																className="text-muted-foreground"
																onClick={() => handleMoveVariable(idx, -1)}
																aria-label={t("Move up")}
															>
																<ArrowUp className="size-3.5" />
															</Button>
															<Button
																type="button"
																variant="ghost"
																size="icon-sm"
																disabled={idx === variables.length - 1}
																className="text-muted-foreground"
																onClick={() => handleMoveVariable(idx, 1)}
																aria-label={t("Move down")}
															>
																<ArrowDown className="size-3.5" />
															</Button>
														</>
													)}
													<Button
														type="button"
														variant="ghost"
														size="icon-sm"
														className="text-muted-foreground hover:text-destructive"
														onClick={() => handleRemoveVariable(idx)}
														aria-label={t("Remove variable")}
													>
														<Trash2 className="size-3.5" />
													</Button>
												</div>
											</div>
										</div>

										{isExpanded && (
											<div className="grid grid-cols-1 gap-x-6 gap-y-4 border-t bg-muted/20 p-4 sm:grid-cols-2">
												<div className="space-y-2">
													<Label>{t("Variable key")}</Label>
													<Input
														value={item.key}
														onChange={(e) =>
															handleUpdateVariable(idx, { key: e.target.value })
														}
														aria-invalid={keyHasError}
														className="font-mono text-sm placeholder:font-sans"
														placeholder="APP_PORT"
													/>
													{keyFormatInvalid && (
														<p className="text-xs text-destructive">
															{t(
																"Invalid variable name (use letters, digits, underscores; cannot start with a digit)",
															)}
														</p>
													)}
													{keyDuplicate && (
														<p className="text-xs text-destructive">
															{t("Duplicate variable name")}
														</p>
													)}
													{keyMissing && (
														<p className="text-xs text-destructive">
															{t("Variable key is required")}
														</p>
													)}
												</div>
												<div className="space-y-2">
													<Label>{t("Label")}</Label>
													<Input
														value={item.label}
														onChange={(e) =>
															handleUpdateVariable(idx, {
																label: e.target.value,
															})
														}
														aria-invalid={labelMissing}
														placeholder={t("e.g. Service port")}
													/>
													{labelMissing && (
														<p className="text-xs text-destructive">
															{t("Label is required")}
														</p>
													)}
												</div>
												<div className="space-y-2">
													<Label>{t("Default value")}</Label>
													{item.multiline ? (
														<Textarea
															value={item.defaultValue}
															onChange={(e) =>
																handleUpdateVariable(idx, {
																	defaultValue: e.target.value,
																})
															}
															rows={2}
															className="font-mono text-sm placeholder:font-sans"
														/>
													) : (
														<Input
															value={item.defaultValue}
															onChange={(e) =>
																handleUpdateVariable(idx, {
																	defaultValue: e.target.value,
																})
															}
															className="font-mono text-sm placeholder:font-sans"
														/>
													)}
												</div>
												<div className="space-y-2">
													<Label>{t("Placeholder")}</Label>
													<Input
														value={item.placeholder}
														onChange={(e) =>
															handleUpdateVariable(idx, {
																placeholder: e.target.value,
															})
														}
													/>
												</div>
												<div className="space-y-2 sm:col-span-2">
													<Label>{t("Description")}</Label>
													<Input
														value={item.description}
														onChange={(e) =>
															handleUpdateVariable(idx, {
																description: e.target.value,
															})
														}
													/>
												</div>
												<div className="flex items-center gap-2 sm:col-span-2">
													<Switch
														id={`ext-tpl-var-multiline-${idx}`}
														checked={item.multiline}
														onCheckedChange={(checked) =>
															handleUpdateVariable(idx, {
																multiline: checked,
															})
														}
													/>
													<Label
														htmlFor={`ext-tpl-var-multiline-${idx}`}
														className="cursor-pointer font-normal text-muted-foreground"
													>
														{t("Multiline")}
													</Label>
												</div>
											</div>
										)}
									</div>
								);
							})}
						</div>
					)}
				</TabsContent>

				<TabsContent
					value="preview"
					className="mt-0 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-6 py-5"
				>
					{variables.length > 0 && (
						<p className="shrink-0 text-xs text-muted-foreground">
							{t("Rendered preview using variable defaults.")}
						</p>
					)}
					{content.trim() ? (
						<CodeEditor
							value={previewRendered}
							readOnly
							height="100%"
							className="h-full w-full"
							wrapperClassName="min-h-0 flex-1 overflow-hidden"
							language={editorLanguage}
							completionSource={DISABLE_COMPLETION}
							lineWrapping
						/>
					) : (
						<EmptyState
							icon={FileCode2}
							title={t("Nothing to preview")}
							description={t(
								"Write template content first to inspect the rendered output.",
							)}
						/>
					)}
				</TabsContent>
			</Tabs>

			<DialogFooter className="border-t px-6 py-4">
				<Button type="button" variant="secondary" onClick={onBack}>
					{t("Cancel")}
				</Button>
				<Button
					type="button"
					onClick={handleSave}
					isLoading={upsertTemplate.isPending}
					disabled={!canSave}
				>
					{t("Save template")}
				</Button>
			</DialogFooter>
		</>
	);
};
