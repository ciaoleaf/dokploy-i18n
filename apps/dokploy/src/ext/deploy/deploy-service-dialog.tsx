import {
	Check,
	ChevronsUpDown,
	Loader2,
	Plus,
	RefreshCw,
	X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "~/components/ui/button";
import {
	Command,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
} from "~/components/ui/command";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "~/components/ui/dialog";
import { Label } from "~/components/ui/label";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "~/components/ui/popover";
import { Skeleton } from "~/components/ui/skeleton";
import { useExtTranslation } from "~/ext/i18n";
import { cn } from "~/lib/utils";
import { api } from "~/utils/api";

const optionsWithDefault = (
	first: string | null | undefined,
	values: string[] = [],
) =>
	Array.from(
		new Set(
			[first ?? "", ...values].map((value) => value.trim()).filter(Boolean),
		),
	);

interface ExtDeployableService {
	id: string;
	name: string;
}

interface ExtCanvasConfirm {
	service: ExtDeployableService & { type: string };
	action: string;
}

export const isExtComposeDeployConfirm = (
	confirm: ExtCanvasConfirm | null | undefined,
): confirm is ExtCanvasConfirm =>
	confirm?.action === "deploy" && confirm.service.type === "compose";

export const ExtCanvasDeployDialog = ({
	confirm,
	onClose,
}: {
	confirm: ExtCanvasConfirm | null;
	onClose: () => void;
}) => {
	if (!isExtComposeDeployConfirm(confirm)) return null;
	return (
		<ExtDeployServiceDialog
			key={confirm.service.id}
			service={confirm.service}
			open
			onOpenChange={(open) => !open && onClose()}
		/>
	);
};

interface ComboboxProps {
	value: string;
	onChange: (value: string) => void;
	options: string[];
	defaultValue?: string | null;
	placeholder: string;
	searchPlaceholder: string;
	emptyText: string;
	defaultBadgeLabel: string;
	customOptionLabel: (val: string) => string;
	allowClear?: boolean;
	clearLabel?: string;
	isLoading?: boolean;
	loadingText?: string;
	errorText?: string;
}

const SearchableCombobox = ({
	value,
	onChange,
	options,
	defaultValue,
	placeholder,
	searchPlaceholder,
	emptyText,
	defaultBadgeLabel,
	customOptionLabel,
	allowClear,
	clearLabel,
	isLoading,
	loadingText,
	errorText,
}: ComboboxProps) => {
	const [open, setOpen] = useState(false);
	const [search, setSearch] = useState("");
	const trimmedSearch = search.trim();
	const canUseCustom =
		trimmedSearch.length > 0 && !options.includes(trimmedSearch);

	const select = (next: string) => {
		onChange(next);
		setOpen(false);
		setSearch("");
	};

	return (
		<Popover modal open={open} onOpenChange={setOpen}>
			<div className="relative flex items-center">
				<PopoverTrigger asChild>
					<Button
						type="button"
						variant="outline"
						role="combobox"
						aria-expanded={open}
						className={cn(
							"w-full justify-between text-sm font-normal",
							value ? "font-mono" : "text-muted-foreground",
						)}
					>
						<span className={cn("truncate", allowClear && value && "pr-7")}>
							{value || placeholder}
						</span>
						<ChevronsUpDown className="ml-2 size-4 shrink-0 opacity-50" />
					</Button>
				</PopoverTrigger>
				{allowClear && value && (
					<button
						type="button"
						onClick={() => select("")}
						title={clearLabel || placeholder}
						aria-label={clearLabel || placeholder}
						className="absolute right-9 inline-flex size-5 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
					>
						<X className="size-3.5" />
					</button>
				)}
			</div>
			<PopoverContent
				className="w-[var(--radix-popover-trigger-width)] p-0"
				align="start"
			>
				<Command>
					<CommandInput
						placeholder={searchPlaceholder}
						value={search}
						onValueChange={setSearch}
					/>
					<CommandList className="max-h-[min(300px,calc(var(--radix-popover-content-available-height)-3.5rem))] [scrollbar-width:thin]! [&::-webkit-scrollbar]:block! [&::-webkit-scrollbar]:w-1.5! [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-border">
						{isLoading ? (
							<div className="flex items-center justify-center py-4 text-xs text-muted-foreground">
								<Loader2 className="mr-2 size-3.5 animate-spin" />
								{loadingText}
							</div>
						) : (
							<>
								{errorText && (
									<p className="border-b px-3 py-2 text-xs text-amber-600 dark:text-amber-400">
										{errorText}
									</p>
								)}
								<CommandEmpty>{emptyText}</CommandEmpty>
								<CommandGroup>
									{allowClear && clearLabel && (
										<CommandItem
											value={`${clearLabel} empty`}
											onSelect={() => select("")}
										>
											<Check
												className={cn(
													"size-4 shrink-0",
													!value ? "opacity-100" : "opacity-0",
												)}
											/>
											<span className="truncate text-sm text-muted-foreground">
												{clearLabel}
											</span>
										</CommandItem>
									)}
									{options.map((option) => (
										<CommandItem
											key={option}
											value={option}
											onSelect={() => select(option)}
										>
											<Check
												className={cn(
													"size-4 shrink-0",
													value === option ? "opacity-100" : "opacity-0",
												)}
											/>
											<span
												className="truncate font-mono text-sm"
												title={option}
											>
												{option}
											</span>
											{option === defaultValue && (
												<span className="ml-auto text-xs text-muted-foreground">
													{defaultBadgeLabel}
												</span>
											)}
										</CommandItem>
									))}
									{canUseCustom && (
										<CommandItem
											value={`__custom__:${trimmedSearch}`}
											onSelect={() => select(trimmedSearch)}
										>
											<Plus className="size-4 shrink-0" />
											<span className="truncate text-sm">
												{customOptionLabel(trimmedSearch)}
											</span>
										</CommandItem>
									)}
								</CommandGroup>
							</>
						)}
					</CommandList>
				</Command>
			</PopoverContent>
		</Popover>
	);
};

interface Props {
	service: ExtDeployableService;
	open?: boolean;
	onOpenChange?: (open: boolean) => void;
}

export const ExtDeployServiceDialog = ({
	service,
	open: controlledOpen,
	onOpenChange: controlledOnOpenChange,
}: Props) => {
	const { t } = useExtTranslation();
	const utils = api.useUtils();

	const [internalOpen, setInternalOpen] = useState(false);
	const isControlled = controlledOpen !== undefined;
	const open = isControlled ? controlledOpen : internalOpen;
	const setOpen = (next: boolean) => {
		if (!next) setDraft(undefined);
		if (!isControlled) setInternalOpen(next);
		controlledOnOpenChange?.(next);
	};

	const [draft, setDraft] = useState<{
		branch?: string;
		arg?: { key: string; value: string };
	}>();

	const configQuery = api.extDeploy.getConfig.useQuery(
		{ composeId: service.id },
		{
			enabled: open,
			staleTime: 0,
		},
	);

	const config = configQuery.data;
	const ready =
		open && configQuery.isSuccess && configQuery.fetchStatus === "idle";
	const canListBranches =
		!!config?.supportsBranch && config.sourceType !== "git";
	const branchesQuery = api.extDeploy.getBranches.useQuery(
		{ composeId: service.id },
		{
			enabled: ready && canListBranches,
			staleTime: 0,
			retry: false,
		},
	);

	const deployMutation = api.extDeploy.deploy.useMutation();
	const selectedBranch = draft?.branch ?? config?.defaultBranch ?? "";
	const draftArg =
		draft?.arg && draft.arg.key === config?.argKey
			? draft.arg.value
			: undefined;
	const argValue = draftArg ?? config?.currentArgValue ?? "";

	const branchNames = useMemo(
		() =>
			optionsWithDefault(
				config?.defaultBranch,
				branchesQuery.isError
					? []
					: branchesQuery.data?.map((item) => item.name),
			),
		[branchesQuery.data, branchesQuery.isError, config?.defaultBranch],
	);
	const argOptions = useMemo(
		() => optionsWithDefault(config?.currentArgValue, config?.presets),
		[config?.currentArgValue, config?.presets],
	);

	const handleDeploy = async () => {
		if (!ready || !config) return;
		const trimmedBranch = draft?.branch?.trim();

		try {
			await deployMutation.mutateAsync({
				composeId: service.id,
				branch:
					config.supportsBranch && trimmedBranch ? trimmedBranch : undefined,
				argOverrides:
					config.enabled && draftArg !== undefined
						? { [config.argKey]: draftArg.trim() }
						: undefined,
			});

			toast.success(t("Deployment started"));
			setOpen(false);
			await Promise.all([
				utils.environment.one.invalidate(),
				utils.compose.one.invalidate({ composeId: service.id }),
				utils.extDeploy.getConfig.invalidate({ composeId: service.id }),
				utils.deployment.allByType.invalidate({
					id: service.id,
					type: "compose",
				}),
			]);
		} catch (error) {
			toast.error(
				error instanceof Error
					? error.message
					: t("Failed to start deployment"),
			);
		}
	};

	const handlePrefetch = () => {
		void utils.extDeploy.getConfig.prefetch({ composeId: service.id });
	};

	const hasEnhancedControls = Boolean(
		config?.supportsBranch || config?.enabled,
	);

	return (
		<Dialog open={open} onOpenChange={setOpen}>
			{!isControlled && (
				<DialogTrigger asChild>
					<Button
						size="sm"
						className="h-8 px-4 font-semibold"
						onMouseEnter={handlePrefetch}
					>
						{t("Deploy")}
					</Button>
				</DialogTrigger>
			)}
			<DialogContent className="sm:max-w-lg">
				<DialogHeader>
					<DialogTitle>
						{t("Deploy {{name}}", { name: service.name })}
					</DialogTitle>
					<DialogDescription>
						{hasEnhancedControls
							? t(
									"Temporarily override settings for this deployment without changing service defaults.",
								)
							: t("Start a new deployment of this service.")}
					</DialogDescription>
				</DialogHeader>

				{configQuery.isError && !configQuery.isFetching ? (
					<div role="alert" className="flex items-center justify-between gap-2">
						{t("Failed to load deployment settings")}
						<Button
							type="button"
							variant="outline"
							onClick={() => configQuery.refetch()}
						>
							{t("Retry")}
						</Button>
					</div>
				) : !config ? (
					<div className="space-y-4 py-1" aria-busy="true">
						<div className="space-y-2">
							<Skeleton className="h-4 w-20" />
							<Skeleton className="h-10 w-full rounded-lg" />
						</div>
						<div className="space-y-2">
							<Skeleton className="h-4 w-24" />
							<Skeleton className="h-10 w-full rounded-lg" />
						</div>
					</div>
				) : (
					hasEnhancedControls && (
						<div className="space-y-4 py-1">
							{config.supportsBranch && (
								<div className="space-y-2">
									<div className="flex items-center justify-between gap-2">
										<Label>{t("Git Branch")}</Label>
										{canListBranches && (
											<Button
												type="button"
												variant="ghost"
												size="sm"
												className="text-muted-foreground"
												disabled={branchesQuery.isFetching}
												onClick={() => branchesQuery.refetch()}
											>
												<RefreshCw
													className={cn(
														"size-3",
														branchesQuery.isFetching && "animate-spin",
													)}
												/>
												{t("Refresh")}
											</Button>
										)}
									</div>

									<SearchableCombobox
										value={selectedBranch}
										onChange={(branch) => setDraft({ ...draft, branch })}
										options={branchNames}
										defaultValue={config.defaultBranch}
										placeholder={t("Select branch")}
										searchPlaceholder={t("Search branches...")}
										emptyText={t("No branch found.")}
										defaultBadgeLabel={t("Default")}
										customOptionLabel={(value) =>
											t('Use "{{value}}"', { value })
										}
										isLoading={
											branchesQuery.isLoading || (!ready && !branchesQuery.data)
										}
										loadingText={t("Loading branches...")}
										errorText={
											branchesQuery.isError
												? t(
														"Failed to load remote branches. Type a branch name to use it directly.",
													)
												: undefined
										}
									/>
								</div>
							)}

							{config.enabled && (
								<div className="space-y-2">
									<div className="flex items-center justify-between gap-2">
										<Label>{t("Build Parameter")}</Label>
										<span className="font-mono text-xs text-muted-foreground">
											{config.argKey}
										</span>
									</div>

									<SearchableCombobox
										value={argValue}
										onChange={(arg) =>
											setDraft({
												...draft,
												arg: { key: config.argKey, value: arg },
											})
										}
										options={argOptions}
										defaultValue={config.currentArgValue}
										placeholder={t("None (empty)")}
										searchPlaceholder={t("Search or enter value...")}
										emptyText={t("No preset found.")}
										defaultBadgeLabel={t("Default")}
										customOptionLabel={(value) =>
											t('Use "{{value}}"', { value })
										}
										allowClear
										clearLabel={t("None (empty)")}
									/>
								</div>
							)}
						</div>
					)
				)}

				<DialogFooter>
					<Button
						type="button"
						variant="secondary"
						disabled={deployMutation.isPending}
						onClick={() => setOpen(false)}
					>
						{t("Cancel")}
					</Button>
					<Button
						type="button"
						isLoading={deployMutation.isPending}
						disabled={!ready}
						onClick={handleDeploy}
					>
						{t("Deploy")}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
};
