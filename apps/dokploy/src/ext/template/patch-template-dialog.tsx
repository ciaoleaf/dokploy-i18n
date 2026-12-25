import { FileCode2 } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "~/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "~/components/ui/dialog";
import { useExtTranslation } from "~/ext/i18n";
import { api } from "~/utils/api";
import { TemplateApplyView } from "./template-apply-view";
import {
	TemplateEditView,
	type TemplateItem,
	TemplateManageListView,
} from "./template-editor-view";

type DialogView = "apply" | "manage-list" | "manage-edit";

interface Props {
	entityId: string;
	entityType: "application" | "compose";
	trigger?: ReactNode;
}

export const ExtPatchTemplateDialog = ({
	entityId,
	entityType,
	trigger,
}: Props) => {
	const { t } = useExtTranslation();
	const utils = api.useUtils();
	const [open, setOpen] = useState(false);
	const [view, setView] = useState<DialogView>("apply");
	const [editReturnView, setEditReturnView] = useState<"apply" | "manage-list">(
		"manage-list",
	);
	const [editingTemplate, setEditingTemplate] = useState<TemplateItem | null>(
		null,
	);
	const [selectedTemplateId, setSelectedTemplateId] = useState("");

	const { data: permissions } = api.user.getPermissions.useQuery();
	const canManage = !!permissions?.service.create;
	const canDelete = !!permissions?.service.delete;

	const { data: compose } = api.compose.one.useQuery(
		{ composeId: entityId },
		{ enabled: open && entityType === "compose" && !!entityId },
	);
	const { data: application } = api.application.one.useQuery(
		{ applicationId: entityId },
		{ enabled: open && entityType === "application" && !!entityId },
	);
	const { data: existingPatches } = api.patch.byEntityId.useQuery(
		{ id: entityId, type: entityType },
		{ enabled: open && !!entityId },
	);
	const { data: templates = [], isPending: isLoadingTemplates } =
		api.extTemplate.list.useQuery(undefined, { enabled: open });

	const removeTemplate = api.extTemplate.remove.useMutation();
	const entity = entityType === "compose" ? compose : application;

	useEffect(() => {
		if (!open) return;
		if (templates.length === 0) {
			setSelectedTemplateId("");
			return;
		}
		const first = templates[0];
		if (
			first &&
			(!selectedTemplateId ||
				!templates.some((item) => item.templateId === selectedTemplateId))
		) {
			setSelectedTemplateId(first.templateId);
		}
	}, [open, templates, selectedTemplateId]);

	const openEditor = (
		template: TemplateItem | null,
		returnTo: "apply" | "manage-list",
	) => {
		setEditingTemplate(template);
		setEditReturnView(returnTo);
		setView("manage-edit");
	};

	const handleDeleteTemplate = async (templateId: string) => {
		try {
			await removeTemplate.mutateAsync({ templateId });
			toast.success(t("Template deleted"));
			await utils.extTemplate.list.invalidate();
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : t("Failed to delete template"),
			);
		}
	};

	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				setOpen(next);
				if (next) {
					setView("apply");
				}
			}}
		>
			<DialogTrigger asChild>
				{trigger ?? (
					<Button size="xs" variant="outline">
						<FileCode2 className="size-3.5" />
						{t("From template")}
					</Button>
				)}
			</DialogTrigger>

			<DialogContent className="flex h-[min(680px,85vh)] flex-col gap-0 overflow-hidden p-0 sm:max-w-4xl">
				{view === "apply" && (
					<TemplateApplyView
						entityId={entityId}
						entityType={entityType}
						entityName={entity?.name}
						entityAppName={entity?.appName}
						existingPatches={existingPatches}
						templates={templates}
						isLoadingTemplates={isLoadingTemplates}
						canManage={canManage}
						selectedTemplateId={selectedTemplateId}
						onSelectTemplate={setSelectedTemplateId}
						onOpenCreateTemplate={() => openEditor(null, "apply")}
						onEditTemplate={(template) => openEditor(template, "apply")}
						onOpenManageTemplates={() => setView("manage-list")}
						onClose={() => setOpen(false)}
					/>
				)}

				{view === "manage-list" && (
					<TemplateManageListView
						templates={templates}
						canDelete={canDelete}
						onBack={() => setView("apply")}
						onCreate={() => openEditor(null, "manage-list")}
						onEdit={(template) => openEditor(template, "manage-list")}
						onDelete={handleDeleteTemplate}
					/>
				)}

				{view === "manage-edit" && (
					<TemplateEditView
						key={editingTemplate?.templateId ?? "new"}
						initialTemplate={editingTemplate}
						onBack={() => setView(editReturnView)}
						onSaved={(savedTemplateId) => {
							setSelectedTemplateId(savedTemplateId);
							setView(editReturnView);
						}}
					/>
				)}
			</DialogContent>
		</Dialog>
	);
};
