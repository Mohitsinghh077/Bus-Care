import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const passengerHash = await bcrypt.hash("BusCare@123", 10);
  const officerHash = await bcrypt.hash("Transport@123", 10);
  const depotHash = await bcrypt.hash("Depot@123", 10);
  const teamHash = await bcrypt.hash("Rescue@123", 10);
  const adminHash = await bcrypt.hash("Admin@123", 10);

  const dept = await prisma.transportDepartment.upsert({
    where: { code: "SRT-EC" },
    update: {},
    create: {
      id: "dept_state_road_transport",
      name: "State Road Transport Emergency Cell (Simulated Portal)",
      code: "SRT-EC",
      region: "Statewide Public Transit Corridor",
      hotline: "1800-103-0108",
      isSimulated: true,
    },
  });

  const centralDepot = await prisma.depot.upsert({
    where: { code: "DEP-CTR-01" },
    update: {},
    create: {
      id: "depot_central",
      name: "Central City Bus Depot",
      code: "DEP-CTR-01",
      city: "Bengaluru Central",
      address: "Kempegowda Transit Hub, Bay 12",
      departmentId: dept.id,
    },
  });

  await prisma.depot.upsert({
    where: { code: "DEP-HWY-02" },
    update: {},
    create: {
      id: "depot_highway",
      name: "NH-44 Express Highway Depot",
      code: "DEP-HWY-02",
      city: "North Corridor",
      address: "KM 24 Express Service Yard",
      departmentId: dept.id,
    },
  });

  const teamAlpha = await prisma.responseTeam.upsert({
    where: { code: "RT-ALPHA-01" },
    update: {},
    create: {
      id: "team_alpha",
      name: "Rapid Mechanic Unit Alpha-1",
      code: "RT-ALPHA-01",
      vehicleNumber: "KA-01-SRV-101",
      contactPhone: "+91 98450 90001",
      specialty: "Heavy Engine & Axle Breakdown",
      status: "AVAILABLE",
      depotId: centralDepot.id,
    },
  });

  const mohit = await prisma.user.upsert({
    where: { email: "mohit@buscare.app" },
    update: {},
    create: {
      name: "Mohit Sharma",
      email: "mohit@buscare.app",
      password: passengerHash,
      role: "PASSENGER",
    },
  });

  await prisma.user.upsert({
    where: { email: "officer@transport.buscare.app" },
    update: {},
    create: {
      name: "Arvind Verma (Transport Officer)",
      email: "officer@transport.buscare.app",
      password: officerHash,
      role: "TRANSPORT_OFFICER",
      departmentId: dept.id,
    },
  });

  await prisma.user.upsert({
    where: { email: "depot.central@transport.buscare.app" },
    update: {},
    create: {
      name: "Vikram Nair (Central Depot Mgr)",
      email: "depot.central@transport.buscare.app",
      password: depotHash,
      role: "DEPOT_MANAGER",
      departmentId: dept.id,
      depotId: centralDepot.id,
    },
  });

  await prisma.user.upsert({
    where: { email: "team.alpha@transport.buscare.app" },
    update: {},
    create: {
      name: "Alpha-1 Field Lead",
      email: "team.alpha@transport.buscare.app",
      password: teamHash,
      role: "RESPONSE_TEAM",
      departmentId: dept.id,
      depotId: centralDepot.id,
      responseTeamId: teamAlpha.id,
    },
  });

  await prisma.user.upsert({
    where: { email: "admin@buscare.app" },
    update: {},
    create: {
      name: "Super Admin",
      email: "admin@buscare.app",
      password: adminHash,
      role: "SUPER_ADMIN",
      departmentId: dept.id,
    },
  });

  await prisma.incident.upsert({
    where: { incidentCode: "INC-20261124-001" },
    update: {},
    create: {
      incidentCode: "INC-20261124-001",
      userId: mohit.id,
      busNumber: "KA-01-AB-1234",
      routeNumber: "42A",
      location: "Silk Board Flyover, Outer Ring Road, Bengaluru, Karnataka, India",
      latitude: 12.9177,
      longitude: 77.6238,
      emergencyType: "Bus Breakdown",
      description:
        "Rear axle suspension fault near Silk Board ramp. Hazard lights active.",
      passengerCount: 34,
      contactNumber: "+91 98765 43210",
      priority: "HIGH",
      status: "RECEIVED",
      syncStatus: "SYNCED",
      departmentId: dept.id,
    },
  });

  console.log("BusCare Transport Department PostgreSQL database seeded.");
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
