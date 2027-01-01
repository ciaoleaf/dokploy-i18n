import {
	EXT_DEFAULT_ARG_KEY,
	EXT_VARIABLE_KEY,
} from "@dokploy/server/ext/shared";
import { Pencil, Plus, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { SwitchRow } from "~/components/shared/switch-row";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Skeleton } from "~/components/ui/skeleton";
import { useExtTranslation } from "~/ext/i18n";
import { cn } from "~/lib/utils";
import { api } from "~/utils/api";

interface Props {
	composeId: string;
}

export const ExtComposeDeployPresetSettings = ({ composeId }: Props) => {
	const { t } = useExtTranslation();
	const utils = api.useUtils();
	const { data: permissions, isLoading: permissionsLoading } =
		api.user.getPermissions.useQuery();
	const canEdit = permissions?.service.read && permissions.service.create;
	const {
		data: config,
		isLoading: configLoading,
		isError,
		refetch,
		isFetching,
	} = api.extDeploy.getConfig.useQuery(
		{ composeId },
		{ enabled: !!composeId && !!canEdit },
	);
	const saveConfig = api.extDeploy.saveConfig.useMutation();

	const [editing, setEditing] = useState(false);
	const [draftEnabled, setDraftEnabled] = useState<boolean | null>(null);
	const [draftArgKey, setDraftArgKey] = useState(EXT_DEFAULT_ARG_KEY);
	const [draftPresets, setDraftPresets] = useState<string[]>([]);
	const [newPresetInput, setNewPresetInput] = useState("");

	useEffect(() => {
		setEditing(false);
		setDraftEnabled(null);
		setNewPresetInput("");
	}, [composeId]);

	if (!composeId || (permissions && !canEdit)) {
		return null;
	}

	if (permissionsLoading || configLoading) {
		return (
			<div
				aria-busy="true"
				className="flex items-center justify-between gap-4 rounded-lg border px-4 py-3"
			>
				<div className="flex min-w-0 flex-1 flex-col gap-0.5">
					<Skeleton className="h-5 w-24 max-w-full" />
					<Skeleton className="h-4 w-full max-w-md" />
				</div>
				<Skeleton className="h-5 w-9 shrink-0 rounded-full" />
			</div>
		);
	}

	if (canEdit && isError) {
		return (
			<div role="alert" className="flex items-center justify-between gap-2">
				{t("Failed to load deployment settings")}
				<Button
					type="button"
					variant="outline"
					disabled={isFetching}
					onClick={() => refetch()}
				>
					{t("Retry")}
				</Button>
			</div>
		);
	}
	if (!canEdit || !config) {
		return null;
	}

	const enabled = draftEnabled ?? config.enabled;
	const savedArgKey = (config.argKey || EXT_DEFAULT_ARG_KEY).trim();
	const savedPresets = config.presets ?? [];

	const trimmedArgKey = draftArgKey.trim();
	const isArgKeyValid = EXT_VARIABLE_KEY.test(trimmedArgKey);

	const appendPreset = (list: string[], raw: string) => {
		const value = raw.trim();
		if (!value || list.includes(value)) return list;
		return [...list, value];
	};

	const effectivePresets = appendPreset(draftPresets, newPresetInput);
	const isDirty =
		trimmedArgKey !== savedArgKey ||
		effectivePresets.length !== savedPresets.length ||
		effectivePresets.some((item, idx) => item !== savedPresets[idx]);

	const openEditor = () => {
		setDraftArgKey(savedArgKey);
		setDraftPresets([...savedPresets]);
		setNewPresetInput("");
		setEditing(true);
	};

	const cancelEditing = () => {
		setEditing(false);
		setNewPresetInput("");
	};

	const handleAddPreset = () => {
		const value = newPresetInput.trim();
		if (!value) return;
		if (!draftPresets.includes(value)) {
			setDraftPresets((prev) => [...prev, value]);
		}
		setNewPresetInput("");
	};

	const handleRemovePreset = (index: number) => {
		setDraftPresets((prev) => prev.filter((_, idx) => idx !== index));
	};

	const handleSetDefault = (index: number) => {
		if (index <= 0 || index >= draftPresets.length) return;
		setDraftPresets((prev) => {
			const target = prev[index];
			if (!target) return prev;
			return [target, ...prev.filter((_, idx) => idx !== index)];
		});
	};

	const persist = async (
		next: {
			enabled: boolean;
			argKey: string;
			presets: string[];
		},
		showSuccessToast: boolean,
	) => {
		try {
			await saveConfig.mutateAsync({
				composeId,
				enabled: next.enabled,
				argKey: next.argKey.trim(),
				presets: next.presets,
			});
			if (showSuccessToast) {
				toast.success(t("Presets saved"));
			}
			await utils.extDeploy.getConfig.invalidate({ composeId });
			setDraftEnabled(null);
			return true;
		} catch (error) {
			setDraftEnabled(null);
			toast.error(
				error instanceof Error ? error.message : t("Failed to save presets"),
			);
			return false;
		}
	};

	const handleToggle = async (nextEnabled: boolean) => {
		if (saveConfig.isPending) return;
		setDraftEnabled(nextEnabled);
		const ok = await persist(
			{
				enabled: nextEnabled,
				argKey: savedArgKey,
				presets: savedPresets,
			},
			false,
		);
		if (!ok) return;
		if (nextEnabled && savedPresets.length === 0) {
			openEditor();
		} else if (!nextEnabled) {
			setEditing(false);
		}
	};

	const handleSave = async () => {
		if (!isArgKeyValid) return;
		const ok = await persist(
			{
				enabled,
				argKey: trimmedArgKey,
				presets: effectivePresets,
			},
			true,
		);
		if (ok) {
			setEditing(false);
			setNewPresetInput("");
		}
	};

	return (
		<div className="overflow-hidden rounded-lg border">
			<SwitchRow
				label={t("Build Parameter")}
				description={t(
					"Provide parameter presets in the deploy dialog to override an environment variable per deployment.",
				)}
				checked={enabled}
				onCheckedChange={handleToggle}
			/>

			{enabled && !editing && (
				<div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3">
					<div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
						<span className="shrink-0 font-mono text-xs text-muted-foreground">
							{savedArgKey}
						</span>
						{savedPresets.length > 0 ? (
							<div className="flex flex-wrap items-center gap-1.5">
								{savedPresets.map((preset, idx) => (
									<Badge
										key={preset}
										variant="secondary"
										className="gap-1.5 font-mono text-xs font-normal"
									>
										<span>{preset}</span>
										{idx === 0 && (
											<span className="font-sans text-[11px] text-muted-foreground">
												{t("Default")}
											</span>
										)}
									</Badge>
								))}
							</div>
						) : (
							<span className="text-xs text-muted-foreground">
								{t("No presets configured")}
							</span>
						)}
					</div>
					<Button
						type="button"
						variant="outline"
						size="sm"
						className="shrink-0"
						onClick={openEditor}
					>
						<Pencil />
						{t("Edit")}
					</Button>
				</div>
			)}

			{enabled && editing && (
				<div className="space-y-4 border-t p-4">
					<div className="space-y-2">
						<Label>{t("Parameter key")}</Label>
						<Input
							value={draftArgKey}
							onChange={(e) => setDraftArgKey(e.target.value)}
							aria-invalid={!isArgKeyValid}
							className="max-w-xs font-mono text-sm placeholder:font-sans"
							placeholder={t("e.g. MAVEN_PROFILE, BUILD_ARGS")}
						/>
						{!isArgKeyValid && (
							<p className="text-xs text-destructive">
								{t(
									"Invalid variable name (use letters, digits, underscores; cannot start with a digit)",
								)}
							</p>
						)}
					</div>

					<div className="space-y-2">
						<div className="flex items-center justify-between gap-2">
							<Label>{t("Preset choices")}</Label>
							{draftPresets.length > 1 && (
								<span className="text-xs text-muted-foreground">
									{t("Click a preset to set as default")}
								</span>
							)}
						</div>

						{draftPresets.length > 0 && (
							<div className="flex flex-wrap items-center gap-1.5">
								{draftPresets.map((preset, idx) => {
									const isDefault = idx === 0;
									return (
										<Badge
											key={preset}
											variant="secondary"
											className={cn(
												"gap-1.5 py-1 pr-1.5 pl-2.5 font-mono text-xs font-normal",
												!isDefault && "hover:bg-secondary/80",
											)}
										>
											{isDefault ? (
												<>
													<span>{preset}</span>
													<span className="font-sans text-[11px] text-muted-foreground">
														{t("Default")}
													</span>
												</>
											) : (
												<button
													type="button"
													onClick={() => handleSetDefault(idx)}
													title={t("Set as default")}
													className="cursor-pointer transition-colors hover:text-foreground"
												>
													{preset}
												</button>
											)}
											<button
												type="button"
												onClick={() => handleRemovePreset(idx)}
												aria-label={t("Remove preset")}
												className="inline-flex size-4 cursor-pointer items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-background/60 hover:text-foreground"
											>
												<X className="size-3" />
											</button>
										</Badge>
									);
								})}
							</div>
						)}

						<div className="flex gap-2">
							<Input
								value={newPresetInput}
								onChange={(e) => setNewPresetInput(e.target.value)}
								onKeyDown={(e) => {
									if (e.key === "Enter") {
										e.preventDefault();
										handleAddPreset();
									}
								}}
								className="font-mono text-sm placeholder:font-sans"
								placeholder={t(
									"Enter a preset and press Enter (e.g. dev, test)",
								)}
							/>
							<Button
								type="button"
								variant="secondary"
								className="shrink-0"
								disabled={!newPresetInput.trim()}
								onClick={handleAddPreset}
							>
								<Plus />
								{t("Add")}
							</Button>
						</div>
					</div>

					<div className="flex justify-end gap-2">
						<Button
							type="button"
							size="sm"
							variant="secondary"
							disabled={saveConfig.isPending}
							onClick={cancelEditing}
						>
							{t("Cancel")}
						</Button>
						<Button
							type="button"
							size="sm"
							isLoading={saveConfig.isPending}
							disabled={!isArgKeyValid || !isDirty}
							onClick={handleSave}
						>
							{t("Save")}
						</Button>
					</div>
				</div>
			)}
		</div>
	);
};
