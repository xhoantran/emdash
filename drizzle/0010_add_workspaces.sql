-- Create workspaces table
CREATE TABLE `workspaces` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`metadata` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX `idx_workspaces_name` ON `workspaces` (`name`);

-- Create workspace_projects junction table
CREATE TABLE `workspace_projects` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
	`project_id` text NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
	`role` text,
	`display_order` integer DEFAULT 0 NOT NULL,
	`metadata` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX `idx_workspace_projects_workspace_id` ON `workspace_projects` (`workspace_id`);
CREATE INDEX `idx_workspace_projects_project_id` ON `workspace_projects` (`project_id`);
CREATE UNIQUE INDEX `idx_workspace_projects_unique` ON `workspace_projects` (`workspace_id`, `project_id`);

-- Create project_analyses table (commit-pinned analysis results)
CREATE TABLE `project_analyses` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_project_id` text NOT NULL REFERENCES workspace_projects(id) ON DELETE CASCADE,
	`commit_sha` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`framework` text,
	`endpoints` text,
	`data_stores` text,
	`infrastructure` text,
	`data_flows` text,
	`components` text,
	`summary` text,
	`analysis_log` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX `idx_project_analyses_wp_id` ON `project_analyses` (`workspace_project_id`);
CREATE INDEX `idx_project_analyses_commit` ON `project_analyses` (`workspace_project_id`, `commit_sha`);

-- Create workspace_connections table (cross-project relationships)
CREATE TABLE `workspace_connections` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
	`source_project_id` text NOT NULL REFERENCES workspace_projects(id) ON DELETE CASCADE,
	`target_project_id` text NOT NULL REFERENCES workspace_projects(id) ON DELETE CASCADE,
	`connection_type` text NOT NULL,
	`label` text,
	`metadata` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX `idx_workspace_connections_workspace_id` ON `workspace_connections` (`workspace_id`);
CREATE INDEX `idx_workspace_connections_source` ON `workspace_connections` (`source_project_id`);
CREATE INDEX `idx_workspace_connections_target` ON `workspace_connections` (`target_project_id`);
