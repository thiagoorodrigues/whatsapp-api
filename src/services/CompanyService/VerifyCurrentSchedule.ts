import { QueryTypes } from "sequelize";
import sequelize from "../../database";

type Result = {
  id: number;
  currentSchedule: [];
  startTime: string;
  endTime: string;
  inActivity: boolean;
};

// The database runs in UTC: weekday and time are taken in Brasília, or a
// 08:00-23:59 schedule was "closed" from 21:00 to 23:59 (and the weekday
// changed 3 hours early).
const VerifyCurrentSchedule = async (id: string | number): Promise<Result> => {
  const sql = `
    select
      s.id,
      s.currentWeekday,
      s.currentSchedule,
        (s.currentSchedule->>'startTime')::time "startTime",
        (s.currentSchedule->>'endTime')::time "endTime",
        (
          (now() at time zone 'America/Sao_Paulo')::time >= (s.currentSchedule->>'startTime')::time and
          (now() at time zone 'America/Sao_Paulo')::time <= (s.currentSchedule->>'endTime')::time
        ) "inActivity"
    from (
      SELECT
            c.id,
            to_char((now() at time zone 'America/Sao_Paulo')::date, 'day') currentWeekday,
            (array_to_json(array_agg(s))->>0)::jsonb currentSchedule
      FROM "Companies" c, jsonb_array_elements(c.schedules) s
      WHERE s->>'weekdayEn' like trim(to_char((now() at time zone 'America/Sao_Paulo')::date, 'day')) and c.id = :id
      GROUP BY 1, 2
    ) s
    where s.currentSchedule->>'startTime' not like '' and s.currentSchedule->>'endTime' not like '';
  `;

  const result: Result = await sequelize.query(sql, {
    replacements: { id },
    type: QueryTypes.SELECT,
    plain: true
  });

  return result;
};

export default VerifyCurrentSchedule;
