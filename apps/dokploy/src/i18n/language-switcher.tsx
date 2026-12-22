import { Languages } from "lucide-react";
import { useEffect, useState } from "react";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "~/components/ui/select";
import { cn } from "~/lib/utils";
import {
	isLocale,
	LOCALE_LABELS,
	LOCALE_SHORT_LABELS,
	LOCALES,
} from "./config";
import { useI18nSwitcherRegistry, useTranslation } from "./index";

/**
 * Matches Dokploy's ThemeSwitcher pill style for up to 3 locales, and
 * automatically upgrades to shadcn/ui Select when more locales are added.
 */
function SwitcherControl({
	className,
	showIcon = false,
}: {
	className?: string;
	showIcon?: boolean;
}) {
	const { t, locale, setLocale } = useTranslation();

	if (LOCALES.length <= 3) {
		return (
			<div
				className={cn(
					// Matches ThemeSwitcher's exact width using Tailwind's spacing token: 3*7 + 2*0.5 + 2*0.5 = 23 + 2px border.
					"inline-flex w-[calc(var(--spacing)*23+2px)] items-center gap-0.5 rounded-full border border-input p-0.5",
					className,
				)}
			>
				{LOCALES.map((item) => {
					const active = locale === item;
					return (
						<button
							key={item}
							type="button"
							aria-pressed={active}
							aria-label={LOCALE_LABELS[item]}
							title={LOCALE_LABELS[item]}
							onClick={() => setLocale(item)}
							className={cn(
								"flex h-7 flex-1 items-center justify-center rounded-full text-xs font-medium text-muted-foreground transition-colors hover:text-foreground",
								active && "bg-accent text-foreground",
							)}
						>
							{LOCALE_SHORT_LABELS[item]}
						</button>
					);
				})}
			</div>
		);
	}

	return (
		<Select
			value={locale}
			onValueChange={(value) => {
				if (isLocale(value)) setLocale(value);
			}}
		>
			<SelectTrigger
				size="sm"
				aria-label={t("Language")}
				onPointerDown={(event) => event.stopPropagation()}
				className={cn(
					"w-auto gap-1.5 rounded-full py-0 pr-2 pl-2.5 text-xs leading-none data-[size=sm]:h-7",
					className,
				)}
			>
				{showIcon && <Languages className="size-3.5 text-muted-foreground" />}
				<SelectValue />
			</SelectTrigger>
			<SelectContent position="popper" align="end" className="min-w-[116px]">
				{LOCALES.map((item) => (
					<SelectItem key={item} value={item} className="text-xs">
						{LOCALE_LABELS[item]}
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	);
}

/**
 * Marks that the current layout already provides an inline language switcher
 * (e.g. inside a dropdown menu that only mounts when opened).
 */
export function InlineSwitcherAnchor() {
	const { registerInlineSwitcher } = useI18nSwitcherRegistry();

	useEffect(() => registerInlineSwitcher(), [registerInlineSwitcher]);

	return null;
}

/**
 * Inline language switcher injected into the account menu and onboarding footer.
 * Registers itself so the floating fallback switcher stays hidden while this is mounted.
 */
export function LanguageSwitcher({
	className,
	showIcon,
}: {
	className?: string;
	showIcon?: boolean;
}) {
	const { registerInlineSwitcher } = useI18nSwitcherRegistry();

	useEffect(() => registerInlineSwitcher(), [registerInlineSwitcher]);

	return <SwitcherControl className={className} showIcon={showIcon} />;
}

/**
 * Automatic fallback: renders a discreet corner switcher only when no inline
 * LanguageSwitcher is mounted (e.g. if an upstream layout refactor moves the anchor).
 */
export function FallbackLanguageSwitcher() {
	const { hasInlineSwitcher } = useI18nSwitcherRegistry();
	const [mounted, setMounted] = useState(false);

	useEffect(() => {
		setMounted(true);
	}, []);

	if (!mounted || hasInlineSwitcher) return null;

	return (
		<div className="fixed right-3 bottom-3 z-50 rounded-full bg-background/90 shadow-md backdrop-blur">
			<SwitcherControl showIcon />
		</div>
	);
}
