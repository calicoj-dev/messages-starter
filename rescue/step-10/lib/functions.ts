import "server-only";
import { z } from "zod";
import { freeTimes, type Appointment, type Service } from "@/lib/calendar";
import type { Conversation } from "@/lib/attend";
import { defineFunction, type AssistantFunction } from "@/lib/claude";
import { showMoney } from "@/lib/money";
import { showDay, showTime, validDate } from "@/lib/dates";
import type { Base } from "@/lib/supabase/server";

// Everything the assistant can do. If it is not on this list, it cannot do it.

async function findService(base: Base, name: string): Promise<Service | null> {
  const { data } = await base.from("services").select("id, name, price, minutes");
  const same = (t: string) => t.trim().toLowerCase();
  return data?.find((s) => same(s.name) === same(name)) ?? null;
}

const NO_SERVICE = { said: "Looked for a service that does not exist", answer: { error: "That service does not exist. Use see_services." } };
const service = z.string().describe("Exact name of the service, as shown in see_services");
const day = z.string().describe("Date YYYY-MM-DD");

const seeServices = (chat: Conversation) => defineFunction({
  name: "see_services",
  description: "Lists the services of the business with their price and length. Use it before talking about prices or services.",
  data: z.object({}),
  run: async () => {
    const { data, error } = await chat.base.from("services").select("name, price, minutes").order("price");
    if (error) return { said: "Could not see the services", answer: { error: "The list of services could not be read." } };
    return { said: "Looked at the services", answer: { services: data.map((s) => ({ name: s.name, price: showMoney(s.price), minutes: s.minutes })) } };
  },
});

const seeFreeTimes = (chat: Conversation) => defineFunction({
  name: "see_free_times",
  description: "Says at what times a service fits on a day. Always use it before offering a time.",
  data: z.object({ service, day }),
  run: async (d) => {
    const s = await findService(chat.base, d.service);
    if (!s) return NO_SERVICE;
    if (!validDate(d.day)) return { said: "Looked for a date that does not exist", answer: { error: "That date does not exist." } };
    const { data, error } = await chat.base.rpc("busy_times", { p_day: d.day });
    if (error) return { said: "Could not see the calendar", answer: { error: "The calendar could not be read." } };
    const free = freeTimes(d.day, s.minutes, data);
    return { said: `Looked at the calendar for ${showDay(d.day)}`, answer: { day: showDay(d.day), free_times: free.length ? free : "None: it is closed or full. Offer another day." } };
  },
});

const FAILURES: Record<string, string> = {
  TAKEN: "Someone just took that time. Look at the free times again.",
  DATE: "That time has already passed or is more than two months away.",
  PHONE: "The phone must have between 7 and 15 digits.",
  TOO_MANY: "That phone already has 3 appointments to confirm.",
};

const bookAppointment = (chat: Conversation) => defineFunction({
  name: "book_appointment",
  description: "Books an appointment. Use it only when the person has already said yes to the service, the day and the time, and has given their name.",
  data: z.object({
    service,
    day,
    time: z.string().describe("24-hour time HH:MM, one of those given by see_free_times"),
    name: z.string().describe("Name the person gave"),
    phone: z.string().describe("Leave it empty. Write it only if WhatsApp did not show the phone and the person gave it to you"),
  }),
  run: async (d) => {
    const s = await findService(chat.base, d.service);
    if (!s) return NO_SERVICE;
    const { data: busy } = await chat.base.rpc("busy_times", { p_day: d.day });
    if (!validDate(d.day) || !freeTimes(d.day, s.minutes, busy ?? []).includes(d.time)) {
      return { said: "That time was not free", answer: { error: "That time is not free. Use see_free_times." } };
    }
    const { data: code, error } = await chat.base.rpc("book_appointment", { p_service: s.id, p_day: d.day, p_time: d.time, p_name: d.name, p_phone: chat.phone || d.phone });
    if (error) return { said: "Could not book the appointment", answer: { error: FAILURES[error.message] ?? "The appointment could not be booked." } };
    return {
      said: "Booked the appointment",
      answer: { code, service: s.name, price: showMoney(s.price), day: showDay(d.day), time: showTime(d.time), status: "pending: the business will confirm it" },
    };
  },
});

const cancelAppointment = (chat: Conversation) => defineFunction({
  name: "cancel_appointment",
  description: "Cancels an appointment with its code of 8 letters and numbers. Use it only if the person gave the code and said they want to cancel.",
  data: z.object({ code: z.string().describe("Code of the appointment") }),
  run: async (d) => {
    const { data, error } = await chat.base.rpc("cancel_appointment", { p_code: d.code });
    const appointment = data?.[0];
    if (error || !appointment) return { said: "Did not find that appointment", answer: { error: "There is no active appointment with that code." } };
    return { said: "Cancelled the appointment", answer: { cancelled: true, service: appointment.service, day: showDay(appointment.day), time: showTime(appointment.starts_at) } };
  },
});

const seeMyAppointments = (chat: Conversation) => defineFunction({
  name: "see_my_appointments",
  description: "Says which upcoming appointments the person who is writing has, with their code. It takes no data: the app knows who is writing.",
  data: z.object({}),
  run: async () => {
    if (!chat.phone) return { said: "Could not see their appointments", answer: { error: "WhatsApp did not show the phone. Ask for the code of the appointment." } };
    const { data, error } = await chat.base.rpc("appointments_of", { p_conversation: chat.id });
    if (error) return { said: "Could not see their appointments", answer: { error: "The appointments could not be read." } };
    const appointments = (data as Pick<Appointment, "code" | "service" | "day" | "starts_at" | "status">[]).map((a) => ({ ...a, day: showDay(a.day), starts_at: showTime(a.starts_at) }));
    return { said: "Looked at this person's appointments", answer: { appointments: appointments.length ? appointments : "They have no upcoming appointments with this phone." } };
  },
});

const handToPerson = (chat: Conversation) => defineFunction({
  name: "hand_to_person",
  description: "Hands the conversation to a person of the business. Use it if they ask for it, if there is a complaint or if you cannot solve it. After using it you do not answer any more.",
  data: z.object({ reason: z.string().describe("In one short sentence, what the person needs") }),
  run: async (d) => {
    const { error } = await chat.base.rpc("hand_to_person", { p_conversation: chat.id, p_reason: d.reason });
    if (error) return { said: "Could not hand over the conversation", answer: { error: "The owner could not be told. Ask them to call the business." } };
    return { said: "Handed the conversation to a person", answer: { told: true, next: "Say goodbye and say that a person from the business will answer right here." } };
  },
});

export const functionsFor = (chat: Conversation): AssistantFunction[] => [seeServices(chat), seeFreeTimes(chat), bookAppointment(chat), cancelAppointment(chat), seeMyAppointments(chat), handToPerson(chat)];
