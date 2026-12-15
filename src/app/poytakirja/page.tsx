"use client";

import Link from "next/link";
import { useState, type ChangeEvent } from "react";
import TextareaAutosize from "react-textarea-autosize";

const fields = [
    { label: "Puheenjohtaja", multiline: false },
    { label: "Sihteeri", multiline: false },
    { label: "Sijainti", multiline: false },
    { label: "1. Kokouksen avaus", multiline: true },
    { label: "2. Kokouksen laillisuus ja päätösvaltaisuus", multiline: true },
    { label: "3. Ilmoitusasiat ja posti", multiline: true },
    { label: "4. Uusien kannatusjäsenten hyväksyminen", multiline: true },
    { label: "5. Muut esille tulevat asiat", multiline: true },
    { label: "6. Kokouksen päättäminen", multiline: true },
] as const;

type FieldValues = Partial<Record<(typeof fields)[number]["label"], string>>;

export default function Poytakirja() {
    const [values, setValues] = useState<FieldValues>({});
    const [copyStatus, setCopyStatus] = useState<"idle" | "copying" | "copied" | "failed">("idle");

    return <>
        <Link className="action-button absolute top-0 right-0 z-[1000] m-4" href="/">
            Kartta
        </Link>

        <div className="flex flex-col items-center justify-center h-full gap-4">
            <div className="flex flex-col gap-4 w-full items-center justify-center m-4">
                {fields.map(({ label, multiline }) => {
                    const fieldProps = {
                        className: "minutes-field-control",
                        placeholder: " ",
                        value: values[label] ?? "",
                        onChange: ({ currentTarget }: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
                            const { value } = currentTarget;
                            setValues((current) => ({ ...current, [label]: value }));
                        },
                    };
                    return (
                        <label key={label} className={`minutes-field ${multiline ? "minutes-field-multiline" : "minutes-field-single"}`}>
                            {multiline ? (
                                <TextareaAutosize {...fieldProps} rows={3} minRows={3} maxRows={8} />
                            ) : (
                                <input {...fieldProps} type="text" />
                            )}
                            <span className="minutes-field-label">{label}</span>
                        </label>
                    );
                })}
                <button
                    type="button"
                    className="action-button w-1/2"
                    disabled={copyStatus === "copying"}
                    onClick={async () => {
                        // use navigator.clipboard.writeText to write
                        const poytakirja = fields.map(({ label, multiline }) => {
                            const value = values[label] ?? "";
                            return multiline ? `\n${label}\n${value}\n` : `${label}: ${value}\n`;
                        }).join("");
                        setCopyStatus("copying");
                        try {
                            await navigator.clipboard.writeText(poytakirja);
                            setCopyStatus("copied");
                        } catch {
                            setCopyStatus("failed");
                        }
                    }}
                >
                    Kopioi pöytäkirja
                </button>
                <p role="status" lang="fi" className="text-center text-sm">
                    {copyStatus === "copied" && "Pöytäkirja kopioitu leikepöydälle."}
                    {copyStatus === "failed" && "Pöytäkirjaa ei voitu kopioida."}
                </p>
            </div>
        </div>
    </>
}

