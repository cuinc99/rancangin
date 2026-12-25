-- IF NOT EXISTS: database yang sudah tayang memiliki tabel ini sebelum migrasi dipakai.
CREATE TABLE IF NOT EXISTS `ai_quota` (
	`id` integer PRIMARY KEY NOT NULL,
	`day` text NOT NULL,
	`used` integer NOT NULL,
	`last_ms` integer NOT NULL
);
