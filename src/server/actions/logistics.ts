"use server";

import { revalidatePath } from "next/cache";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { spareParts } from "@/db/schema";
import { assertActionRole } from "@/lib/auth-server";

const sparePartSchema = z.object({
  sku: z.string().trim().min(3),
  name: z.string().trim().min(3),
  category: z.enum(["LAMPU", "KELISTRIKAN", "KABEL", "TIANG"]),
  unit: z.string().trim().min(1),
  stockQty: z.number().int().min(0),
  minStockQty: z.number().int().min(0),
  unitPriceIdr: z.number().int().min(0),
});

export async function createSparePart(raw: z.infer<typeof sparePartSchema>) {
  await assertActionRole(["DISHUB_ADMIN"]);
  const input = sparePartSchema.parse(raw);

  await db.insert(spareParts).values({
    ...input,
    updatedAt: new Date(),
  });
  revalidatePath("/admin/disposisi");
}

export async function restockSparePart(input: { id: number; addQty: number }) {
  await assertActionRole(["DISHUB_ADMIN"]);
  if (input.addQty <= 0) throw new Error("Jumlah tambah stok harus lebih dari 0.");

  await db
    .update(spareParts)
    .set({
      stockQty: sql`${spareParts.stockQty} + ${input.addQty}`,
      updatedAt: new Date(),
    })
    .where(eq(spareParts.id, input.id));

  revalidatePath("/admin/disposisi");
}
